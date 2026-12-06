require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const dataDir = path.join(__dirname, "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "ehrana.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('customer','producer','admin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 producer_id INTEGER NOT NULL REFERENCES users(id),
 name TEXT NOT NULL,
 category TEXT NOT NULL,
 description TEXT DEFAULT '',
 price_rsd INTEGER NOT NULL CHECK(price_rsd > 0),
 unit TEXT NOT NULL DEFAULT 'kom',
 emoji TEXT NOT NULL DEFAULT '🛍️',
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 customer_id INTEGER NOT NULL REFERENCES users(id),
 customer_name TEXT NOT NULL,
 phone TEXT NOT NULL,
 address TEXT NOT NULL,
 note TEXT DEFAULT '',
 status TEXT NOT NULL DEFAULT 'new',
 total_rsd INTEGER NOT NULL,
 fee_rsd INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 order_id INTEGER NOT NULL REFERENCES orders(id),
 product_id INTEGER NOT NULL REFERENCES products(id),
 producer_id INTEGER NOT NULL REFERENCES users(id),
 product_name TEXT NOT NULL,
 quantity INTEGER NOT NULL,
 unit_price_rsd INTEGER NOT NULL,
 line_total_rsd INTEGER NOT NULL,
 producer_status TEXT NOT NULL DEFAULT 'new'
);
`);
const feePercent = Math.max(0, Math.min(30, Number(process.env.PLATFORM_FEE_PERCENT || 5)));
const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || "";
if (adminEmail && adminPassword && !db.prepare("SELECT id FROM users WHERE email=?").get(adminEmail)) {
 const hash = bcrypt.hashSync(adminPassword, 12);
 db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')").run("E-HRANA administrator", adminEmail, hash);
}
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
 store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
 secret: process.env.SESSION_SECRET || "development-only-change-me",
 resave: false, saveUninitialized: false,
 cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const safeUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });
function auth(req,res,next){ if(!req.session.userId) return res.status(401).json({error:"Prijavite se da biste nastavili."}); const u=db.prepare("SELECT id,name,email,role FROM users WHERE id=?").get(req.session.userId); if(!u){req.session.destroy(()=>{});return res.status(401).json({error:"Sesija je istekla."});} req.user=u; next(); }
function role(...roles){return (req,res,next)=>{if(!req.user || !roles.includes(req.user.role)) return res.status(403).json({error:"Nemate dozvolu za ovu radnju."});next();};}
function clean(v,max=500){return String(v??"").trim().slice(0,max);}
app.get("/api/me",(req,res)=>{if(!req.session.userId)return res.json({user:null});const u=db.prepare("SELECT id,name,email,role FROM users WHERE id=?").get(req.session.userId);res.json({user:u||null});});
app.post("/api/register",async(req,res)=>{
 const name=clean(req.body.name,100),email=clean(req.body.email,160).toLowerCase(),password=String(req.body.password||""),roleValue=req.body.role;
 if(name.length<2||!/^\\S+@\\S+\\.\\S+$/.test(email)||password.length<10||!["customer","producer"].includes(roleValue)) return res.status(400).json({error:"Unesite ime, ispravan email, lozinku od najmanje 10 znakova i tip naloga."});
 try{const hash=await bcrypt.hash(password,12);const result=db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)").run(name,email,hash,roleValue);req.session.userId=result.lastInsertRowid;res.json({user:{id:result.lastInsertRowid,name,email,role:roleValue}});}catch(e){res.status(409).json({error:"Ovaj email je već registrovan."});}
});
app.post("/api/login",async(req,res)=>{const email=clean(req.body.email,160).toLowerCase(),password=String(req.body.password||"");const u=db.prepare("SELECT * FROM users WHERE email=?").get(email);if(!u||!(await bcrypt.compare(password,u.password_hash)))return res.status(401).json({error:"Email ili lozinka nisu ispravni."});req.session.userId=u.id;res.json({user:safeUser(u)});});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/products",(req,res)=>{const q=clean(req.query.q,100),category=clean(req.query.category,80);let sql="SELECT p.id,p.name,p.category,p.description,p.price_rsd,p.unit,p.emoji,u.name AS producer_name FROM products p JOIN users u ON u.id=p.producer_id WHERE p.active=1";const args=[];if(q){sql+=" AND (p.name LIKE ? OR p.description LIKE ?)";args.push("%"+q+"%","%"+q+"%");}if(category){sql+=" AND p.category=?";args.push(category);}sql+=" ORDER BY p.id DESC";res.json({products:db.prepare(sql).all(...args)});});
app.post("/api/products",auth,role("producer","admin"),(req,res)=>{const name=clean(req.body.name,100),category=clean(req.body.category,80),description=clean(req.body.description,1000),price=Number(req.body.price_rsd),unit=clean(req.body.unit,20)||"kom",emoji=clean(req.body.emoji,8)||"🛍️";if(name.length<2||!category||!Number.isInteger(price)||price<1||price>100000000)return res.status(400).json({error:"Proverite naziv, kategoriju i cenu proizvoda."});const result=db.prepare("INSERT INTO products(producer_id,name,category,description,price_rsd,unit,emoji) VALUES(?,?,?,?,?,?,?)").run(req.user.id,name,category,description,price,unit,emoji);res.json({id:result.lastInsertRowid});});
app.put("/api/products/:id",auth,role("producer","admin"),(req,res)=>{const p=db.prepare("SELECT * FROM products WHERE id=?").get(Number(req.params.id));if(!p)return res.status(404).json({error:"Proizvod nije pronađen."});if(req.user.role!=="admin"&&p.producer_id!==req.user.id)return res.status(403).json({error:"Ovo nije vaš proizvod."});const name=clean(req.body.name,100),category=clean(req.body.category,80),price=Number(req.body.price_rsd);if(name.length<2||!category||!Number.isInteger(price)||price<1)return res.status(400).json({error:"Neispravni podaci."});db.prepare("UPDATE products SET name=?,category=?,description=?,price_rsd=?,unit=?,emoji=? WHERE id=?").run(name,category,clean(req.body.description,1000),price,clean(req.body.unit,20)||"kom",clean(req.body.emoji,8)||"🛍️",p.id);res.json({ok:true});});
app.delete("/api/products/:id",auth,role("producer","admin"),(req,res)=>{const p=db.prepare("SELECT * FROM products WHERE id=?").get(Number(req.params.id));if(!p)return res.status(404).json({error:"Proizvod nije pronađen."});if(req.user.role!=="admin"&&p.producer_id!==req.user.id)return res.status(403).json({error:"Ovo nije vaš proizvod."});db.prepare("UPDATE products SET active=0 WHERE id=?").run(p.id);res.json({ok:true});});
app.post("/api/orders",auth,role("customer"),(req,res)=>{
 const customerName=clean(req.body.customer_name,100),phone=clean(req.body.phone,40),address=clean(req.body.address,300),note=clean(req.body.note,500),items=Array.isArray(req.body.items)?req.body.items:[];
 if(!customerName||!phone||!address||!items.length||items.length>40)return res.status(400).json({error:"Popunite ime, telefon, adresu i korpu."});
 const normalized=[];for(const item of items){const id=Number(item.product_id),qty=Number(item.quantity),p=db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(id);if(!p||!Number.isInteger(qty)||qty<1||qty>99)return res.status(400).json({error:"Jedan od proizvoda više nije dostupan ili količina nije ispravna."});normalized.push({p,qty});}
 const total=normalized.reduce((s,x)=>s+x.p.price_rsd*x.qty,0),fee=Math.round(total*feePercent/100);
 const tx=db.transaction(()=>{const o=db.prepare("INSERT INTO orders(customer_id,customer_name,phone,address,note,total_rsd,fee_rsd) VALUES(?,?,?,?,?,?,?)").run(req.user.id,customerName,phone,address,note,total,fee);const ins=db.prepare("INSERT INTO order_items(order_id,product_id,producer_id,product_name,quantity,unit_price_rsd,line_total_rsd) VALUES(?,?,?,?,?,?,?)");for(const x of normalized)ins.run(o.lastInsertRowid,x.p.id,x.p.producer_id,x.p.name,x.qty,x.p.price_rsd,x.p.price_rsd*x.qty);return o.lastInsertRowid;});
 const id=tx();res.json({order_id:id,total_rsd:total,message:"Porudžbina je primljena. Plaćanje se dogovara direktno; online naplata nije uključena."});
});
app.get("/api/orders",auth,(req,res)=>{
 let rows;
 if(req.user.role==="admin") rows=db.prepare("SELECT * FROM orders ORDER BY id DESC").all();
 else if(req.user.role==="customer") rows=db.prepare("SELECT * FROM orders WHERE customer_id=? ORDER BY id DESC").all(req.user.id);
 else rows=db.prepare("SELECT DISTINCT o.* FROM orders o JOIN order_items i ON i.order_id=o.id WHERE i.producer_id=? ORDER BY o.id DESC").all(req.user.id);
 const items=db.prepare("SELECT * FROM order_items WHERE order_id=?"+(req.user.role==="producer"?" AND producer_id=?":""));
 res.json({orders:rows.map(o=>({...o,items:req.user.role==="producer"?items.all(o.id,req.user.id):items.all(o.id)}))});
});
app.patch("/api/orders/:id/status",auth,role("producer","admin"),(req,res)=>{
 const status=clean(req.body.status,30),allowed=["accepted","preparing","shipped","completed","cancelled"];if(!allowed.includes(status))return res.status(400).json({error:"Nepoznat status."});
 const id=Number(req.params.id);
 if(req.user.role==="admin"){db.prepare("UPDATE orders SET status=? WHERE id=?").run(status,id);db.prepare("UPDATE order_items SET producer_status=? WHERE order_id=?").run(status,id);}
 else {const own=db.prepare("SELECT COUNT(*) n FROM order_items WHERE order_id=? AND producer_id=?").get(id,req.user.id).n;if(!own)return res.status(404).json({error:"Porudžbina nije pronađena."});db.prepare("UPDATE order_items SET producer_status=? WHERE order_id=? AND producer_id=?").run(status,id,req.user.id);}
 res.json({ok:true});
});
app.get("/api/admin/summary",auth,role("admin"),(req,res)=>{const total=db.prepare("SELECT COUNT(*) n FROM orders").get().n;const gross=db.prepare("SELECT COALESCE(SUM(total_rsd),0) n FROM orders").get().n;const fees=db.prepare("SELECT COALESCE(SUM(fee_rsd),0) n FROM orders").get().n;const producers=db.prepare("SELECT COUNT(*) n FROM users WHERE role='producer'").get().n;res.json({orders:total,gross_rsd:gross,calculated_platform_fee_rsd:fees,producers,fee_percent:feePercent});});
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`E-HRANA radi na http://localhost:${PORT}`));
