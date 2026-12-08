/**
 * Kiểm tra & chuẩn hoá số điện thoại di động thực tại Việt Nam.
 * Hỗ trợ định dạng: 0xxxxxxxxx, +84xxxxxxxxx, 84xxxxxxxxx (cho phép khoảng trắng/dấu chấm/gạch ngang).
 * Chỉ chấp nhận đầu số nhà mạng di động hợp lệ của Bộ TT&TT Việt Nam và loại bỏ các dãy số ảo phổ biến.
 */
const VN_CARRIER_PREFIXES = {
  // Viettel
  '032': 'Viettel',
  '033': 'Viettel',
  '034': 'Viettel',
  '035': 'Viettel',
  '036': 'Viettel',
  '037': 'Viettel',
  '038': 'Viettel',
  '039': 'Viettel',
  '086': 'Viettel',
  '096': 'Viettel',
  '097': 'Viettel',
  '098': 'Viettel',
  // MobiFone
  '070': 'MobiFone',
  '076': 'MobiFone',
  '077': 'MobiFone',
  '078': 'MobiFone',
  '079': 'MobiFone',
  '089': 'MobiFone',
  '090': 'MobiFone',
  '093': 'MobiFone',
  // VinaPhone
  '081': 'VinaPhone',
  '082': 'VinaPhone',
  '083': 'VinaPhone',
  '084': 'VinaPhone',
  '085': 'VinaPhone',
  '088': 'VinaPhone',
  '091': 'VinaPhone',
  '094': 'VinaPhone',
  // Vietnamobile
  '052': 'Vietnamobile',
  '056': 'Vietnamobile',
  '058': 'Vietnamobile',
  '092': 'Vietnamobile',
  // Gmobile
  '059': 'Gmobile',
  '099': 'Gmobile',
  // Itelecom / Wintel / MVNO
  '055': 'Wintel',
  '087': 'Itelecom',
};

const SEQUENTIAL_SUBSCRIBERS = new Set([
  '0123456',
  '1234567',
  '2345678',
  '3456789',
  '9876543',
  '8765432',
  '7654321',
  '6543210',
]);

function normalizeVnPhone(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) return `0${cleaned.slice(3)}`;
  if (cleaned.startsWith('84') && cleaned.length === 11) return `0${cleaned.slice(2)}`;
  return cleaned;
}

function validateRealVnPhone(raw) {
  const normalized = normalizeVnPhone(raw);
  if (!normalized) {
    return { valid: false, message: 'Vui lòng nhập số điện thoại' };
  }
  if (!/^0\d{9}$/.test(normalized)) {
    return {
      valid: false,
      message: 'Số điện thoại Việt Nam phải gồm đúng 10 chữ số (bắt đầu bằng 0 hoặc +84)',
    };
  }

  const prefix = normalized.slice(0, 3);
  const carrier = VN_CARRIER_PREFIXES[prefix];
  if (!carrier) {
    return {
      valid: false,
      message: `Đầu số ${prefix} không thuộc nhà mạng di động hợp lệ tại Việt Nam`,
    };
  }

  const subscriber = normalized.slice(3);
  if (/^(\d)\1{6}$/.test(subscriber) || /(\d)\1{5}/.test(subscriber)) {
    return {
      valid: false,
      message: 'Số điện thoại không hợp lệ (dãy số lặp bất thường)',
    };
  }
  if (SEQUENTIAL_SUBSCRIBERS.has(subscriber)) {
    return {
      valid: false,
      message: 'Số điện thoại không hợp lệ (vui lòng dùng số điện thoại thực, không dùng dãy số mẫu)',
    };
  }

  return { valid: true, normalized, carrier };
}

module.exports = { normalizeVnPhone, validateRealVnPhone, VN_CARRIER_PREFIXES };
