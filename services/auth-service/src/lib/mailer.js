const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;

function isSmtpConfigured() {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }
  return transporter;
}

async function sendOtpEmail({ to, code, purpose, ttlSeconds }) {
  const minutes = Math.max(1, Math.round(ttlSeconds / 60));
  const isRegister = purpose === 'register';
  const isAddRole = purpose === 'add_role';
  const subject = isRegister
    ? `[FoodFast] Mã OTP xác nhận đăng ký: ${code}`
    : isAddRole
      ? `[FoodFast] Mã OTP kích hoạt thêm vai trò: ${code}`
      : `[FoodFast] Mã OTP đặt lại mật khẩu: ${code}`;

  const title = isRegister
    ? 'Xác nhận đăng ký tài khoản FoodFast'
    : isAddRole
      ? 'Xác nhận kích hoạt thêm vai trò trên FoodFast'
      : 'Yêu cầu đặt lại mật khẩu FoodFast';
  const intro = isRegister
    ? 'Cảm ơn bạn đã đăng ký FoodFast. Vui lòng nhập mã OTP dưới đây để hoàn tất kích hoạt tài khoản:'
    : isAddRole
      ? 'Bạn đang đăng ký thêm vai trò mới trên tài khoản FoodFast hiện có. Vui lòng nhập mã OTP dưới đây để xác nhận:'
      : 'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Vui lòng nhập mã OTP dưới đây:';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #eee; border-radius: 14px; background: #ffffff;">
      <div style="font-size: 20px; font-weight: 800; color: #111827; margin-bottom: 12px;">
        Food<span style="color: #EE4D2D;">Fast</span>
      </div>
      <h2 style="font-size: 18px; color: #111827; margin: 0 0 10px;">${title}</h2>
      <p style="font-size: 14px; color: #4B5563; line-height: 1.6; margin: 0 0 20px;">${intro}</p>
      <div style="text-align: center; padding: 16px; background: #FFF1EE; border: 1px dashed #EE4D2D; border-radius: 12px; margin-bottom: 20px;">
        <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #EE4D2D;">${code}</span>
      </div>
      <p style="font-size: 13px; color: #6B7280; margin: 0 0 6px;">Mã OTP có hiệu lực trong <strong>${minutes} phút</strong> và chỉ dùng một lần.</p>
      <p style="font-size: 12px; color: #9CA3AF; margin: 0;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này và không chia sẻ mã cho bất kỳ ai.</p>
    </div>
  `;

  const isLocalTestEmail = process.env.NODE_ENV !== 'production' && /@[^@]+\.local$/i.test(String(to || '').trim());
  const mailer = isLocalTestEmail ? null : getTransporter();
  if (!mailer) {
    console.log(`\n[OTP][DEV MODE] purpose=${purpose} to=${to} code=${code} (expires in ${minutes}m)\n`);
    return { deliveryMode: 'dev' };
  }

  await mailer.sendMail({
    from: config.smtp.from,
    to,
    subject,
    text: `${title}\nMa OTP cua ban la: ${code}\nMa co hieu luc trong ${minutes} phut.`,
    html,
  });

  console.log(`[OTP][SMTP] Sent ${purpose} OTP to ${to}`);
  return { deliveryMode: 'smtp' };
}

module.exports = { isSmtpConfigured, sendOtpEmail };
