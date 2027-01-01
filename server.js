import "dotenv/config";
import { seoMiddleware } from "./seo.js";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const app = express();
const PORT = Number(process.env.PORT || 3005);
const JWT_SECRET = process.env.JWT_SECRET || "techstore-secret";

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use((req, _res, next) => {
  if (req.url === "/api" || req.url.startsWith("/api/") || req.url.startsWith("/api?")) {
    req.url = req.url.slice(4) || "/";
    if (req.url.startsWith("?")) req.url = "/" + req.url;
  }
  next();
});
app.use(seoMiddleware(() => mongoConnected ? Product : null));
app.use(express.static(fileURLToPath(new URL("./dist", import.meta.url))));
app.use((req, res, next) => {
  if (req.method === "GET" && !req.originalUrl.startsWith("/api") && req.headers.accept?.includes("text/html")) {
    return res.sendFile(fileURLToPath(new URL("./dist/index.html", import.meta.url)));
  }
  next();
});

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, enum: ["user", "seller", "admin"], default: "user" },
  },
  { timestamps: true },
);

const productSchema = new mongoose.Schema(
  {
    name: String,
    brand: String,
    price: Number,
    category: String,
    product_img: String,
    image: String,
    images: [String],
    year: Number,
    mileage: String,
    engine: String,
    transmission: String,
    fuel: String,
    drive: String,
    description: String,
    likes: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    items: Array,
    shippingAddress: String,
    phone: String,
    fullName: String,
    paymentMethod: String,
    total: Number,
    status: { type: String, default: "pending" },
  },
  { timestamps: true },
);

const User = mongoose.models.User || mongoose.model("User", userSchema);
const Product =
  mongoose.models.Car || mongoose.model("Car", productSchema, "cars");
const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);

let mongoConnected = false;
const memoryUsers = [];
const memoryProducts = [];
const memoryOrders = [];
const memoryCarts = new Map();

async function connectDatabase() {
  if (!process.env.MONGO_URI) {
    console.log(
      "MONGO_URI topilmadi; vaqtinchalik xotira rejimida ishga tushmoqda.",
    );
    return;
  }

  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    mongoConnected = true;
    console.log("MongoDB ga muvaffaqiyatli ulanildi.");
  } catch (error) {
    console.log(`MongoDB ulanmadi: ${error.message}`);
    console.log("Vaqtinchalik xotira rejimi yoqildi.");
  }
}

function signToken(user) {
  return jwt.sign({ id: String(user._id), role: user.role }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  });
}

function publicUser(user) {
  if (!user) return null;
  return {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

async function getAuthUser(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET);
    if (mongoConnected) return await User.findById(payload.id);
    return (
      memoryUsers.find((user) => String(user._id) === String(payload.id)) ||
      null
    );
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ message: "Avval tizimga kiring" });
  req.user = user;
  next();
}

async function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return res
      .status(403)
      .json({ message: "Bu amal uchun administrator huquqi kerak" });
  }
  next();
}

app.get("/", (_req, res) => res.json({ message: "AUTOHAUS API ishlayapti" }));

app.post("/users", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ message: "Ism, email va parolni to'ldiring" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res
        .status(400)
        .json({ message: "Email manzilni tekshirib kiriting" });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ message: "Parol kamida 6 ta belgidan iborat bo'lishi kerak" });
    }

    if (mongoConnected) {
      const exists = await User.findOne({ email });
      if (exists)
        return res
          .status(409)
          .json({ message: "Bu email bilan hisob allaqachon mavjud" });
      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await User.create({ name, email, password: hashedPassword });
      return res.status(201).json({
        message: "Ro'yxatdan muvaffaqiyatli o'tdingiz",
        user: publicUser(user),
      });
    }

    if (memoryUsers.some((user) => user.email === email)) {
      return res
        .status(409)
        .json({ message: "Bu email bilan hisob allaqachon mavjud" });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = {
      _id: `user-${memoryUsers.length + 1}`,
      name,
      email,
      password: hashedPassword,
      role: "user",
      createdAt: new Date(),
    };
    memoryUsers.push(user);
    res.status(201).json({
      message: "Ro'yxatdan muvaffaqiyatli o'tdingiz",
      user: publicUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: "Bu email bilan hisob allaqachon mavjud" });
    }
    res.status(500).json({
      message: error.message || "Ro'yxatdan o'tishda xatolik yuz berdi",
    });
  }
});

app.post("/auth/login", async (req, res) => {
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const password = String(req.body.password || "");
  const user = mongoConnected
    ? await User.findOne({ email })
    : memoryUsers.find((item) => item.email === email);

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: "Email yoki parol noto'g'ri" });
  }

  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get("/auth/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.get("/users", requireAuth, requireAdmin, async (_req, res) => {
  const users = mongoConnected
    ? await User.find().select("-password")
    : memoryUsers.map(publicUser);
  res.json({ AllStudents: users });
});

app.patch("/users/role/:id", requireAuth, requireAdmin, async (req, res) => {
  const role = req.body.role;
  if (!["user", "seller", "admin"].includes(role))
    return res.status(400).json({ message: "Noto'g'ri rol" });

  if (mongoConnected) {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true },
    ).select("-password");
    if (!user)
      return res.status(404).json({ message: "Foydalanuvchi topilmadi" });
    return res.json({ user });
  }
  const user = memoryUsers.find((item) => item._id === req.params.id);
  if (!user)
    return res.status(404).json({ message: "Foydalanuvchi topilmadi" });
  user.role = role;
  res.json({ user: publicUser(user) });
});

app.delete("/users/:id", requireAuth, requireAdmin, async (req, res) => {
  if (mongoConnected) {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user)
      return res.status(404).json({ message: "Foydalanuvchi topilmadi" });
  } else {
    const index = memoryUsers.findIndex((item) => item._id === req.params.id);
    if (index === -1)
      return res.status(404).json({ message: "Foydalanuvchi topilmadi" });
    memoryUsers.splice(index, 1);
  }
  res.json({ message: "Foydalanuvchi o'chirildi" });
});

app.get("/cart", requireAuth, (req, res) => {
  const key = String(req.user._id);
  res.json({ cart: memoryCarts.get(key) || { items: [] } });
});

app.post("/cart/items", requireAuth, (req, res) => {
  const key = String(req.user._id);
  const cart = memoryCarts.get(key) || { items: [] };
  const productId = String(req.body.productId || "");
  const quantity = Math.max(1, Number(req.body.quantity || 1));
  const existing = cart.items.find(
    (item) => String(item.product?._id) === productId,
  );
  if (existing) existing.quantity += quantity;
  else
    cart.items.push({
      product: { _id: productId, name: "Mahsulot", price: 0 },
      quantity,
    });
  memoryCarts.set(key, cart);
  res.json({ cart });
});

app.patch("/cart/items/:productId", requireAuth, (req, res) => {
  const key = String(req.user._id);
  const cart = memoryCarts.get(key) || { items: [] };
  const item = cart.items.find(
    (entry) => String(entry.product?._id) === req.params.productId,
  );
  if (item) item.quantity = Math.max(1, Number(req.body.quantity || 1));
  memoryCarts.set(key, cart);
  res.json({ cart });
});

app.delete("/cart/items/:productId", requireAuth, (req, res) => {
  const key = String(req.user._id);
  const cart = memoryCarts.get(key) || { items: [] };
  cart.items = cart.items.filter(
    (entry) => String(entry.product?._id) !== req.params.productId,
  );
  memoryCarts.set(key, cart);
  res.json({ cart });
});

app.delete("/cart", requireAuth, (req, res) => {
  memoryCarts.set(String(req.user._id), { items: [] });
  res.json({ cart: { items: [] } });
});

app.post(["/products", "/products/create"], requireAuth, requireAdmin, async (req, res) => {
  if (!mongoConnected) return res.status(503).json({ message: "MongoDB is unavailable" });
  const { name, brand, price, category, product_img, image, images, year, mileage, engine, transmission, fuel, drive, description, likes } = req.body;
  if (!name || !brand || !category || !Number.isFinite(Number(price)) || Number(price) < 0)
    return res.status(400).json({ message: "name, brand, category and a valid price are required" });
  const photos = Array.isArray(images) ? images.filter(x => typeof x === "string") : [];
  const product = await Product.create({ name, brand, price: Number(price), category, product_img: product_img || image || photos[0] || "", image: image || product_img || photos[0] || "", images: photos.length ? photos : (product_img || image) ? [product_img || image] : [], year, mileage, engine, transmission, fuel, drive, description, likes });
  res.status(201).json({ product });
});

app.put("/products/:id", requireAuth, requireAdmin, async (req, res) => {
  if (!mongoConnected) return res.status(503).json({ message: "MongoDB is unavailable" });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid product id" });
  const allowed = ["name", "brand", "price", "category", "product_img", "image", "images", "year", "mileage", "engine", "transmission", "fuel", "drive", "description", "likes"];
  const updates = Object.fromEntries(allowed.filter(key => key in req.body).map(key => [key, req.body[key]]));
  const product = await Product.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.json({ product });
});

app.delete("/products/:id", requireAuth, requireAdmin, async (req, res) => {
  if (!mongoConnected) return res.status(503).json({ message: "MongoDB is unavailable" });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid product id" });
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.json({ message: "Product deleted" });
});

app.get("/products", async (_req, res) => {
  if (!mongoConnected) return res.status(503).json({ message: "MongoDB is unavailable" });
  const products = await Product.find().sort({ createdAt: -1 });
  res.json({ products });
});

app.get("/products/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid product id" });
  if (!mongoConnected) return res.status(503).json({ message: "MongoDB is unavailable" });
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: "Mahsulot topilmadi" });
  res.json({ product });
});

app.post("/orders", requireAuth, (req, res) => {
  const cart = memoryCarts.get(String(req.user._id)) || { items: [] };
  if (!cart.items.length)
    return res.status(400).json({ message: "Savatingiz bo'sh" });
  const total = cart.items.reduce(
    (sum, item) => sum + (item.product.price || 0) * item.quantity,
    0,
  );
  const order = {
    _id: `order-${memoryOrders.length + 1}`,
    user: req.user._id,
    items: cart.items,
    ...req.body,
    total,
    status: "pending",
    createdAt: new Date(),
  };
  memoryOrders.push(order);
  memoryCarts.set(String(req.user._id), { items: [] });
  res.status(201).json({ order });
});

app.get("/orders/my-orders", requireAuth, (req, res) => {
  const orders = memoryOrders.filter(
    (order) => String(order.user) === String(req.user._id),
  );
  res.json({ orders, data: orders });
});

app.get("/orders/:id", requireAuth, (req, res) => {
  const order = memoryOrders.find((item) => item._id === req.params.id);
  if (!order) return res.status(404).json({ message: "Buyurtma topilmadi" });
  res.json({ order, data: order });
});

app.use((_req, res) =>
  res.status(404).json({ message: "API yo'nalishi topilmadi" }),
);

await connectDatabase();
app.listen(PORT, () => {
  console.log(`AUTOHAUS API http://localhost:${PORT} portida ishga tushdi`);
});

