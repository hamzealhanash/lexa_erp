#!/usr/bin/env node
/**
 * Generates an unencrypted SQLite test database (src/tests/test_data.db)
 * matching the Lexa ERP schema so it can be imported directly via:
 *   Settings -> Data & Storage -> Import Backup
 *
 * Uses Node's built-in `node:sqlite` module (no external dependencies).
 *
 * Usage:
 *   npm run seed:generate
 *   # or with custom output path & bill count:
 *   node scripts/generate-test-data.mjs --out src/tests/test_data.db --bills 40
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};

const outputPath = path.resolve(getArg('--out', 'src/tests/test_data.db'));
const billCount = Math.max(1, Number.parseInt(getArg('--bills', '30'), 10) || 30);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
if (fs.existsSync(outputPath)) {
  fs.unlinkSync(outputPath);
}

const db = new DatabaseSync(outputPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = DELETE;');

db.exec(`
CREATE TABLE IF NOT EXISTS contracts (
    contract_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    contract_name TEXT,
    percentage INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stores (
    store_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    store_name TEXT NOT NULL,
    location TEXT
);

CREATE TABLE IF NOT EXISTS bills (
    bill_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    issue_date TEXT NOT NULL,
    location TEXT,
    total_bill INTEGER NOT NULL DEFAULT 0,
    total_quantity INTEGER NOT NULL DEFAULT 0,
    store_id INTEGER NOT NULL,
    seller TEXT,
    FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS collection (
    payment_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    payment_date TEXT NOT NULL,
    bill_id INTEGER NOT NULL,
    store_id INTEGER NOT NULL,
    amount_total INTEGER NOT NULL,
    amount_received INTEGER NOT NULL DEFAULT 0,
    amount_remaining INTEGER GENERATED ALWAYS AS (amount_total - amount_received) VIRTUAL,
    delivery_status TEXT NOT NULL,
    collection_status TEXT NOT NULL,
    FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (bill_id) REFERENCES bills(bill_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS companys (
    company_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    company_name TEXT,
    contract_id INTEGER NOT NULL,
    extra_services TEXT,
    CONSTRAINT company_contracts_FK FOREIGN KEY (contract_id) REFERENCES contracts(contract_id)
);

CREATE TABLE IF NOT EXISTS items (
    item_id TEXT NOT NULL PRIMARY KEY,
    item_name TEXT NOT NULL,
    price INTEGER DEFAULT (0),
    company_id INTEGER NOT NULL,
    CONSTRAINT items_companys_FK FOREIGN KEY (company_id) REFERENCES companys(company_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchases (
    purchase_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    item_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    price INTEGER,
    total_price INTEGER,
    FOREIGN KEY (item_id) REFERENCES items(item_id),
    FOREIGN KEY (bill_id) REFERENCES bills(bill_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS item_notes (
    item_id TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    content TEXT,
    PRIMARY KEY (item_id, start_date, end_date),
    FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bills_store_id ON bills(store_id);
CREATE INDEX IF NOT EXISTS idx_bills_issue_date ON bills(issue_date);
CREATE INDEX IF NOT EXISTS idx_collection_bill_id ON collection(bill_id);
CREATE INDEX IF NOT EXISTS idx_purchases_bill_id ON purchases(bill_id);
CREATE INDEX IF NOT EXISTS idx_purchases_item_id ON purchases(item_id);
CREATE INDEX IF NOT EXISTS idx_items_company_id ON items(company_id);

CREATE VIEW IF NOT EXISTS view_records AS
SELECT
    b.bill_id,
    b.total_quantity AS quantity,
    b.issue_date,
    s.store_name,
    b.total_bill,
    c.delivery_status,
    c.collection_status
FROM bills b
JOIN stores s ON b.store_id = s.store_id
LEFT JOIN collection c ON b.bill_id = c.bill_id;

CREATE VIEW IF NOT EXISTS view_sales AS
SELECT
    i.item_id,
    i.item_name AS item,
    p.quantity,
    p.price,
    p.total_price,
    b.bill_id,
    comp.company_id,
    comp.company_name,
    b.issue_date
FROM purchases p
JOIN items i ON p.item_id = i.item_id
JOIN bills b ON p.bill_id = b.bill_id
JOIN companys comp ON i.company_id = comp.company_id;

CREATE VIEW IF NOT EXISTS view_items_sales AS
SELECT
    i.item_id,
    i.item_name AS item,
    SUM(p.quantity) AS total_quantity,
    COALESCE(MAX(p.price), 0) AS price,
    SUM(p.total_price) AS total_revenue,
    b.issue_date,
    MAX(n.content) AS note
FROM items i
JOIN purchases p ON i.item_id = p.item_id
JOIN bills b ON p.bill_id = b.bill_id
LEFT JOIN item_notes n ON (i.item_id = n.item_id AND b.issue_date BETWEEN n.start_date AND n.end_date)
GROUP BY i.item_id, b.issue_date;

PRAGMA user_version = 1;
`);

// Deterministic pseudo-random helper so output is reproducible
let seed = 42;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const randInt = (min, max) => min + Math.floor(rand() * (max - min + 1));

const contracts = [
  ['عقد توريد أساسي', 10],
  ['عقد توزيع خاص', 15],
  ['عقد سنوي مخفض', 8],
  ['عقد كبار العملاء', 12],
  ['عقد توريد حصري', 20],
  ['عقد تجريبي', 5],
];

const companies = [
  ['شركة المراعي', 1, 'توصيل مبرد، ضمان الجودة'],
  ['شركة الصافي', 1, 'توصيل يومي'],
  ['شركة نستله', 2, 'خدمات تسويقية'],
  ['الشركة الوطنية للتوزيع', 3, 'لا يوجد'],
  ['بروكتر آند غامبل', 4, 'إدارة مخزون'],
  ['يونيليفر الخليج', 4, 'دعم فني'],
  ['شركة بيبسي كولا', 2, 'تأجير ثلاجات'],
  ['شركة كوكاكولا', 2, 'تأجير ثلاجات'],
  ['شركة حلواني وطحان', 5, 'تعبئة وتغليف'],
  ['شركة قودي', 5, 'تسويق مشترك'],
];

const items = [
  ['ITEM-001', 'حليب طازج 1 لتر', 10, 1],
  ['ITEM-002', 'زبادي طازج صغير', 5, 1],
  ['ITEM-003', 'لبنة تركية 500 جرام', 15, 2],
  ['ITEM-004', 'مياه معدنية 330 مل', 2, 3],
  ['ITEM-005', 'نسكافيه كلاسيك 200 جرام', 25, 3],
  ['ITEM-006', 'عصير برتقال طبيعي', 12, 4],
  ['ITEM-007', 'أرز مصري 5 كيلو', 45, 4],
  ['ITEM-008', 'شامبو هيد آند شولدرز', 30, 5],
  ['ITEM-009', 'صابون تايد 2.5 كيلو', 65, 5],
  ['ITEM-010', 'منظف ديتول 1 لتر', 35, 6],
  ['ITEM-011', 'صابون لوكس', 7, 6],
  ['ITEM-012', 'شيبس ليز عائلي', 15, 7],
  ['ITEM-013', 'ميراندا برتقال 1 لتر', 8, 7],
  ['ITEM-014', 'مياه أروى 1.5 لتر', 3, 8],
  ['ITEM-015', 'سبرايت علب', 2, 8],
  ['ITEM-016', 'طحينة حلواني نخبة', 22, 9],
  ['ITEM-017', 'حلاوة طحينية سادة', 18, 9],
  ['ITEM-018', 'مكرونة قودي 500 جرام', 6, 10],
  ['ITEM-019', 'تونا قودي زينة', 9, 10],
  ['ITEM-020', 'مايونيز قودي أصلي', 14, 10],
];

const stores = [
  ['هايبر بنده - فرع المروج', 'الرياض، حي المروج'],
  ['أسواق العثيم - فرع الربوة', 'الرياض، حي الربوة'],
  ['لولو ماركت - جدة', 'جدة، حي الشاطئ'],
  ['تموينات السلام', 'الدمام، شارع الملك خالد'],
  ['الدانوب - مكة', 'مكة المكرمة، العزيزية'],
  ['أسواق التميمي', 'الخبر، العقربية'],
  ['بقالة الشروق', 'المدينة المنورة، الحزام'],
  ['هايبر نستو', 'الرياض، حي العزيزية'],
  ['سوبرماركت السدحان', 'الرياض، طريق خريص'],
];

const sellers = ['خالد السالم', 'محمد علي', 'أحمد المنصور', 'عمر الحسن', 'فهد العتيبي'];

const pad = (n) => String(n).padStart(2, '0');
const formatDate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;

db.exec('BEGIN');
try {
  const insertContract = db.prepare('INSERT INTO contracts (contract_name, percentage) VALUES (?, ?)');
  for (const row of contracts) insertContract.run(...row);

  const insertCompany = db.prepare('INSERT INTO companys (company_name, contract_id, extra_services) VALUES (?, ?, ?)');
  for (const row of companies) insertCompany.run(...row);

  const insertItem = db.prepare('INSERT INTO items (item_id, item_name, price, company_id) VALUES (?, ?, ?, ?)');
  for (const row of items) insertItem.run(...row);

  const insertStore = db.prepare('INSERT INTO stores (store_name, location) VALUES (?, ?)');
  for (const row of stores) insertStore.run(...row);

  const insertBill = db.prepare(
    'INSERT INTO bills (issue_date, location, total_bill, total_quantity, store_id, seller) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertPurchase = db.prepare(
    'INSERT INTO purchases (bill_id, item_id, quantity, price, total_price) VALUES (?, ?, ?, ?, ?)'
  );
  const insertCollection = db.prepare(
    'INSERT INTO collection (payment_date, bill_id, store_id, amount_total, amount_received, delivery_status, collection_status) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertNote = db.prepare(
    'INSERT INTO item_notes (item_id, start_date, end_date, content) VALUES (?, ?, ?, ?)'
  );

  const now = new Date();
  let totalPurchases = 0;

  for (let i = 0; i < billCount; i++) {
    const daysAgo = randInt(0, 60);
    const issueDate = new Date(now.getTime() - daysAgo * 86400000);
    issueDate.setHours(randInt(8, 20), randInt(0, 59), 0, 0);

    const storeIdx = randInt(0, stores.length - 1);
    const storeId = storeIdx + 1;
    const storeLocation = stores[storeIdx][1].split('،')[0];
    const seller = pick(sellers);

    const lineCount = randInt(2, 5);
    const selectedItems = [];
    const usedIds = new Set();
    while (selectedItems.length < lineCount) {
      const candidate = pick(items);
      if (!usedIds.has(candidate[0])) {
        usedIds.add(candidate[0]);
        selectedItems.push(candidate);
      }
    }

    const lines = selectedItems.map(([itemId, , price]) => {
      const qty = randInt(2, 25);
      return { itemId, qty, price, total: qty * price };
    });

    const totalQty = lines.reduce((sum, l) => sum + l.qty, 0);
    const totalBill = lines.reduce((sum, l) => sum + l.total, 0);

    const billInfo = insertBill.run(formatDate(issueDate), storeLocation, totalBill, totalQty, storeId, seller);
    const billId = Number(billInfo.lastInsertRowid);

    for (const l of lines) {
      insertPurchase.run(billId, l.itemId, l.qty, l.price, l.total);
      totalPurchases++;
    }

    // Mix of collected/delivered, partial/due, and pending deliveries
    const roll = rand();
    let amountReceived = totalBill;
    let collectionStatus = 'collected';
    let deliveryStatus = 'delivered';
    if (roll < 0.3) {
      amountReceived = 0;
      collectionStatus = 'due';
      deliveryStatus = 'pending';
    } else if (roll < 0.6) {
      amountReceived = Math.round(totalBill * (0.3 + rand() * 0.4));
      collectionStatus = 'due';
      deliveryStatus = rand() < 0.5 ? 'delivered' : 'pending';
    }

    const paymentDate = new Date(issueDate.getTime() + randInt(0, 5) * 86400000);
    insertCollection.run(
      formatDate(paymentDate),
      billId,
      storeId,
      totalBill,
      amountReceived,
      deliveryStatus,
      collectionStatus
    );
  }

  const startOfMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const endOfMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-28`;
  insertNote.run('ITEM-001', startOfMonth, endOfMonth, 'عرض خاص على الحليب الطازج');
  insertNote.run('ITEM-005', startOfMonth, endOfMonth, 'مرتفع الطلب هذا الشهر');
  insertNote.run('ITEM-009', startOfMonth, endOfMonth, 'مراجعة السعر مع المورد');

  db.exec('COMMIT');
  console.log(`Created test database: ${outputPath}`);
  console.log(
    `Rows inserted -> contracts: ${contracts.length}, companies: ${companies.length}, items: ${items.length}, stores: ${stores.length}, bills: ${billCount}, purchases: ${totalPurchases}, collections: ${billCount}, notes: 3`
  );
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
} finally {
  db.close();
}
