const db = require('../db');
const { badRequest } = require('../lib/errors');

const toWalletTx = (r) => ({
  id: r.id,
  amount: r.amount,
  balanceAfter: r.balance_after,
  type: r.type,
  reference: r.reference,
  description: r.description,
  createdAt: r.created_at,
});

/** Lấy ví (tạo mới nếu chưa có) và KHOÁ dòng để tránh race condition khi trừ/cộng tiền */
async function lockWallet(client, userId) {
  await client.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  const { rows } = await client.query('SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE', [userId]);
  return rows[0];
}

/** Cộng/trừ tiền và ghi sổ giao dịch. Phải gọi trong transaction. */
async function changeBalance(client, userId, amount, { type, reference, description }) {
  const wallet = await lockWallet(client, userId);
  const balanceAfter = wallet.balance + amount;
  if (balanceAfter < 0) throw badRequest('Insufficient wallet balance');
  await client.query('UPDATE wallets SET balance = $2, updated_at = NOW() WHERE user_id = $1', [userId, balanceAfter]);
  await client.query(
    `INSERT INTO wallet_transactions (user_id, amount, balance_after, type, reference, description)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, amount, balanceAfter, type, reference || null, description || null],
  );
  return balanceAfter;
}

async function getWallet(userId) {
  await db.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  const [{ rows: w }, { rows: tx }] = await Promise.all([
    db.query('SELECT * FROM wallets WHERE user_id = $1', [userId]),
    db.query('SELECT * FROM wallet_transactions WHERE user_id = $1 ORDER BY id DESC LIMIT 20', [userId]),
  ]);
  return { userId, balance: w[0].balance, updatedAt: w[0].updated_at, transactions: tx.map(toWalletTx) };
}

async function topUp(userId, amount) {
  await db.withTransaction((client) =>
    changeBalance(client, userId, amount, { type: 'top_up', description: 'Nạp tiền vào ví (giả lập)' }),
  );
  return getWallet(userId);
}

module.exports = { lockWallet, changeBalance, getWallet, topUp };
