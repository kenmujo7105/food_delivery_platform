const { execSync } = require('child_process');
const env = require('./env');
const { validateRealVnPhone } = require('../../services/auth-service/src/lib/phone');

const PREFIXES = [
  '032', '033', '034', '035', '036', '037', '038', '039',
  '070', '076', '077', '078', '079',
  '081', '082', '083', '084', '085',
  '090', '091', '093', '094', '096', '097', '098',
];

let phoneCounter = Math.floor(Math.random() * 800000) + 100000;

function uniqueVnPhone() {
  for (let attempt = 0; attempt < 100; attempt++) {
    phoneCounter = (phoneCounter + 137) % 9000000;
    const prefix = PREFIXES[(phoneCounter + attempt) % PREFIXES.length];
    const sub = String(1000000 + (phoneCounter % 8999999)).slice(0, 7);
    const candidate = `${prefix}${sub}`;
    if (validateRealVnPhone(candidate).valid) {
      return candidate;
    }
  }
  throw new Error('Could not generate valid VN phone');
}

const DEFAULT_ADDRESS = {
  label: 'Nhà riêng',
  formattedAddress: '268 Lý Thường Kiệt, Phường 14, Quận 10, TP. Hồ Chí Minh',
  latitude: 10.7721,
  longitude: 106.6579,
};

async function request(baseUrl, method, path, { token, body, headers = {}, clientIp = '10.200.0.10' } = {}) {
  const finalHeaders = {
    ...(clientIp ? { 'X-Forwarded-For': clientIp } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

function gw(method, path, opts = {}) {
  return request(env.GATEWAY_URL, method, path, opts);
}

function resolveOtp(email, res) {
  if (res?.data?.devOtp) return res.data.devOtp;
  try {
    const logs = execSync('docker compose logs --tail=200 auth-service', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = [...logs.matchAll(new RegExp(`to=${escaped}\\s+code=(\\d{6})`, 'g'))];
    return matches.length > 0 ? matches[matches.length - 1][1] : null;
  } catch {
    return null;
  }
}

async function loginDemo(email, password = '123456', extra = {}, clientIp) {
  const res = await gw('POST', '/api/auth/login', {
    body: { email, password, ...extra },
    clientIp,
  });
  return res;
}

async function registerFreshUser({
  roles = ['customer'],
  password = '123456',
  fullName = 'Automated Tester',
  address = DEFAULT_ADDRESS,
  clientIp,
} = {}) {
  const ts = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const email = `auto_${ts}@food.local`;
  const phone = uniqueVnPhone();

  const otpRes = await gw('POST', '/api/auth/register/send-otp', {
    body: { email, password, fullName, phone, address, roles },
    clientIp,
  });
  if (otpRes.status !== 200) {
    throw new Error(`send-otp failed (${otpRes.status}): ${JSON.stringify(otpRes.data)}`);
  }
  const otp = resolveOtp(email, otpRes);
  if (!otp) {
    throw new Error(`Could not resolve OTP for ${email}`);
  }
  const regRes = await gw('POST', '/api/auth/register', {
    body: { email, password, fullName, phone, address, roles, otp },
    clientIp,
  });
  if (regRes.status !== 201) {
    throw new Error(`register failed (${regRes.status}): ${JSON.stringify(regRes.data)}`);
  }
  return {
    email,
    phone,
    password,
    token: regRes.data.accessToken,
    user: regRes.data.user,
  };
}

async function waitFor(fetcher, predicate, { timeoutMs = 15000, intervalMs = 250 } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeoutMs) {
    last = await fetcher();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return last;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  DEFAULT_ADDRESS,
  uniqueVnPhone,
  request,
  gw,
  resolveOtp,
  loginDemo,
  registerFreshUser,
  waitFor,
  sleep,
};
