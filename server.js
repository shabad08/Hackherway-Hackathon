/**
 * KisanArth — Backend API Server (v2 with Marketplace)
 * Node.js + Express
 * Run: node server.js
 * API base: http://localhost:3000/api
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Load Data ─────────────────────────────────────────
const cropsData    = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'crops.json'), 'utf8'));
const tradeData    = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'trade.json'), 'utf8'));
const insightsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'insights.json'), 'utf8'));

// ── In-memory marketplace data ────────────────────────
let listings = [
  { id: 'lst-001', cropId: 'wheat', cropName: 'Wheat', qty: 80, price: 2275, state: 'Punjab', grade: 'A', status: 'active', farmerName: 'Gurdev Singh', listedAt: '2024-04-21' },
  { id: 'lst-002', cropId: 'mustard', cropName: 'Mustard', qty: 30, price: 5400, state: 'Rajasthan', grade: 'B', status: 'active', farmerName: 'Deepak Yadav', listedAt: '2024-04-18' },
  { id: 'lst-003', cropId: 'rice', cropName: 'Rice', qty: 50, price: 2183, state: 'West Bengal', grade: 'A', status: 'active', farmerName: 'Rajendra Prasad', listedAt: '2024-04-20' },
];

let orders = [
  { id: 'KA-00124', items: [{ cropId: 'wheat', cropName: 'Wheat', qty: 20, pricePerUnit: 2275, total: 45500 }], customerName: 'Amit Kumar', deliveryState: 'Delhi', totalAmount: 45500, status: 'new', createdAt: '2024-04-23T10:42:00Z' },
  { id: 'KA-00123', items: [{ cropId: 'mustard', cropName: 'Mustard', qty: 10, pricePerUnit: 5400, total: 54000 }], customerName: 'Priya Sharma', deliveryState: 'Rajasthan', totalAmount: 54000, status: 'new', createdAt: '2024-04-22T15:15:00Z' },
  { id: 'KA-00119', items: [{ cropId: 'wheat', cropName: 'Wheat', qty: 35, pricePerUnit: 2275, total: 79625 }], customerName: 'Ramesh Verma', deliveryState: 'Uttar Pradesh', totalAmount: 79625, status: 'dispatched', createdAt: '2024-04-18T09:00:00Z' },
];

let orderIdCounter = 125;
let listingIdCounter = 10;

const sendJSON = (res, data, status = 200) =>
  res.status(status).json({ success: true, data, timestamp: new Date().toISOString() });
const sendError = (res, message, status = 400) =>
  res.status(status).json({ success: false, error: message, timestamp: new Date().toISOString() });

// ══════════════════════════════════════════════════════
//  ORIGINAL ROUTES
// ══════════════════════════════════════════════════════

app.get('/api/health', (req, res) =>
  res.json({ success: true, status: 'KisanArth API v2 running', version: '2.0.0' })
);

app.get('/api/crops', (req, res) => {
  const summary = cropsData.crops.map(c => ({
    id: c.id, name: c.name, nameHi: c.nameHi, image: c.image,
    price: c.price, msp: c.msp, unit: c.unit, production: c.production,
    export: c.export, season: c.season,
    priceVsMSP: c.price >= c.msp ? 'above' : 'below', priceDiff: c.price - c.msp
  }));
  sendJSON(res, summary);
});

app.get('/api/crops/:id', (req, res) => {
  const crop = cropsData.crops.find(c => c.id === req.params.id.toLowerCase());
  if (!crop) return sendError(res, `Crop '${req.params.id}' not found`, 404);
  sendJSON(res, crop);
});

app.get('/api/crops/:id/agronomy', (req, res) => {
  const crop = cropsData.crops.find(c => c.id === req.params.id.toLowerCase());
  if (!crop) return sendError(res, 'Not found', 404);
  sendJSON(res, { crop: crop.name, season: crop.season, sowingMonths: crop.sowingMonths, harvestMonths: crop.harvestMonths, ...crop.agronomy });
});

app.get('/api/crops/:id/mandis', (req, res) => {
  const crop = cropsData.crops.find(c => c.id === req.params.id.toLowerCase());
  if (!crop) return sendError(res, 'Not found', 404);
  let mandis = crop.mandis;
  if (req.query.state) mandis = mandis.filter(m => m.state.toLowerCase().includes(req.query.state.toLowerCase()));
  sendJSON(res, { crop: crop.name, msp: crop.msp, mandis });
});

app.get('/api/prices', (req, res) => {
  let rows = [];
  cropsData.crops.forEach(c => {
    c.mandis.forEach(m => {
      rows.push({
        crop: c.name, cropId: c.id, market: m.market, state: m.state,
        min: m.min, max: m.max, modal: m.modal, msp: c.msp,
        vsMSP: m.modal - c.msp,
        vsMSPLabel: m.modal >= c.msp ? `+₹${m.modal - c.msp}` : `-₹${c.msp - m.modal}`,
        status: m.modal >= c.msp ? 'above' : 'below'
      });
    });
  });
  if (req.query.crop) rows = rows.filter(r => r.cropId.toLowerCase() === req.query.crop.toLowerCase());
  if (req.query.state) rows = rows.filter(r => r.state.toLowerCase().includes(req.query.state.toLowerCase()));
  sendJSON(res, rows);
});

app.post('/api/calculator', (req, res) => {
  const { cropId, qty, cost, sellPrice } = req.body;
  if (!qty || !cost || !sellPrice) return sendError(res, 'qty, cost, and sellPrice are required');
  const qtyNum = parseFloat(qty), costNum = parseFloat(cost), spNum = parseFloat(sellPrice);
  const revenue = qtyNum * spNum, profitLoss = revenue - costNum;
  const breakEven = qtyNum > 0 ? costNum / qtyNum : 0;
  const margin = revenue > 0 ? (profitLoss / revenue) * 100 : 0;
  let cropContext = null;
  if (cropId) {
    const crop = cropsData.crops.find(c => c.id === cropId.toLowerCase());
    if (crop) cropContext = { name: crop.name, msp: crop.msp, currentPrice: crop.price, recommendation: spNum >= crop.msp ? 'Selling price is at or above MSP. Good window.' : `Selling below MSP (₹${crop.msp}/q). Consider selling to government procurement.` };
  }
  let insightType, insightTitle, insightText;
  if (profitLoss > 0 && spNum > breakEven * 1.1) { insightType='profit'; insightTitle='Profitable zone'; insightText=`Selling price is ${Math.round((spNum/breakEven-1)*100)}% above break-even.`; }
  else if (profitLoss >= 0) { insightType='neutral'; insightTitle='Low margin — proceed with caution'; insightText='Margins are thin. Explore reducing input costs.'; }
  else { insightType='loss'; insightTitle='Loss alert'; insightText=`Selling below break-even of ₹${Math.round(breakEven)}/q. Consider MSP scheme.`; }
  sendJSON(res, { inputs:{qty:qtyNum,cost:costNum,sellPrice:spNum}, revenue:Math.round(revenue), totalCost:Math.round(costNum), profitLoss:Math.round(profitLoss), breakEven:Math.round(breakEven), marginPct:parseFloat(margin.toFixed(2)), insight:{type:insightType,title:insightTitle,text:insightText}, cropContext });
});

app.get('/api/trade', (req, res) => sendJSON(res, tradeData));

app.get('/api/insights', (req, res) => {
  let insights = insightsData.insights;
  if (req.query.crop) insights = insights.filter(i => i.crop.toLowerCase() === req.query.crop.toLowerCase());
  if (req.query.type) insights = insights.filter(i => i.type === req.query.type);
  sendJSON(res, insights);
});

app.get('/api/production', (req, res) => {
  const production = cropsData.crops.map(c => ({ crop:c.name, id:c.id, productionMT:c.productionMT, season:c.season, states:c.states }));
  sendJSON(res, { crops:production, history:tradeData.productionHistory });
});

app.get('/api/search', (req, res) => {
  const { q, region, season } = req.query;
  let results = cropsData.crops;
  if (season) results = results.filter(c => c.season.toLowerCase().includes(season.toLowerCase()));
  if (region) results = results.filter(c => c.agronomy.bestRegions.some(r => r.toLowerCase().includes(region.toLowerCase())));
  if (q) { const ql = q.toLowerCase(); results = results.filter(c => c.agronomy.soilType.some(s=>s.toLowerCase().includes(ql)) || c.agronomy.bestRegions.some(r=>r.toLowerCase().includes(ql)) || c.name.toLowerCase().includes(ql)); }
  sendJSON(res, results.map(c => ({ id:c.id, name:c.name, season:c.season, soilType:c.agronomy.soilType, bestRegions:c.agronomy.bestRegions, price:c.price, msp:c.msp })));
});

// ══════════════════════════════════════════════════════
//  MARKETPLACE ROUTES (v2)
// ══════════════════════════════════════════════════════

// ── GET /api/listings — all active crop listings (for customer view)
app.get('/api/listings', (req, res) => {
  let result = listings.filter(l => l.status === 'active');
  if (req.query.crop) result = result.filter(l => l.cropId === req.query.crop.toLowerCase());
  if (req.query.state) result = result.filter(l => l.state.toLowerCase().includes(req.query.state.toLowerCase()));
  // Enrich with crop image and msp from cropsData
  const enriched = result.map(l => {
    const crop = cropsData.crops.find(c => c.id === l.cropId);
    return { ...l, image: crop?.image || '', msp: crop?.msp || null };
  });
  sendJSON(res, enriched);
});

// ── POST /api/listings — farmer posts a new listing
app.post('/api/listings', (req, res) => {
  const { cropId, cropName, qty, price, state, grade, notes, farmerName } = req.body;
  if (!cropId || !qty || !price || !state) return sendError(res, 'cropId, qty, price, state required');
  const listing = {
    id: `lst-${++listingIdCounter}`,
    cropId, cropName: cropName || cropId,
    qty: parseFloat(qty), price: parseFloat(price),
    state, grade: grade || 'B',
    notes: notes || '',
    farmerName: farmerName || 'Verified Farmer',
    status: 'active',
    listedAt: new Date().toISOString().split('T')[0]
  };
  listings.push(listing);
  sendJSON(res, listing, 201);
});

// ── DELETE /api/listings/:id — farmer removes a listing
app.delete('/api/listings/:id', (req, res) => {
  const idx = listings.findIndex(l => l.id === req.params.id);
  if (idx === -1) return sendError(res, 'Listing not found', 404);
  listings[idx].status = 'removed';
  sendJSON(res, { message: 'Listing removed', id: req.params.id });
});

// ── GET /api/orders — farmer sees all orders
app.get('/api/orders', (req, res) => {
  let result = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (req.query.status) result = result.filter(o => o.status === req.query.status);
  sendJSON(res, result);
});

// ── POST /api/orders — customer places an order
app.post('/api/orders', (req, res) => {
  const { items, customerName, deliveryState, totalAmount } = req.body;
  if (!items || !items.length) return sendError(res, 'items array required');
  const order = {
    id: `KA-${String(++orderIdCounter).padStart(5, '0')}`,
    items,
    customerName: customerName || 'Customer',
    deliveryState: deliveryState || '',
    totalAmount: parseFloat(totalAmount) || items.reduce((s, i) => s + i.total, 0),
    status: 'new',
    createdAt: new Date().toISOString()
  };
  orders.push(order);
  sendJSON(res, { orderId: order.id, message: 'Order placed successfully', order }, 201);
});

// ── PATCH /api/orders/:id — farmer updates order status
app.patch('/api/orders/:id', (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return sendError(res, 'Order not found', 404);
  const { status } = req.body;
  const validStatuses = ['new', 'accepted', 'dispatched', 'delivered', 'rejected'];
  if (!validStatuses.includes(status)) return sendError(res, `Invalid status. Must be one of: ${validStatuses.join(', ')}`);
  order.status = status;
  order.updatedAt = new Date().toISOString();
  sendJSON(res, order);
});

// ── GET /api/orders/summary — farmer dashboard stats
app.get('/api/orders/summary', (req, res) => {
  const newOrders = orders.filter(o => o.status === 'new').length;
  const inTransit = orders.filter(o => o.status === 'dispatched').length;
  const completed = orders.filter(o => o.status === 'delivered').length;
  const totalEarned = orders.filter(o => ['delivered','dispatched'].includes(o.status)).reduce((s, o) => s + o.totalAmount, 0);
  sendJSON(res, { newOrders, inTransit, completed, totalEarned });
});

// ── Serve frontend for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🌾  KisanArth API v2 running at http://localhost:${PORT}`);
  console.log(`📡  Original Endpoints:`);
  console.log(`    GET  /api/crops  |  GET /api/crops/:id  |  GET /api/prices`);
  console.log(`    POST /api/calculator  |  GET /api/trade  |  GET /api/insights`);
  console.log(`📦  Marketplace Endpoints:`);
  console.log(`    GET  /api/listings         → All active crop listings`);
  console.log(`    POST /api/listings         → Farmer posts new listing`);
  console.log(`    DEL  /api/listings/:id     → Remove listing`);
  console.log(`    GET  /api/orders           → All orders (farmer view)`);
  console.log(`    POST /api/orders           → Customer places order`);
  console.log(`    PATCH /api/orders/:id      → Update order status\n`);
});
