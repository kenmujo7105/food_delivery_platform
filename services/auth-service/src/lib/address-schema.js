const { z } = require('zod');

const mapAddressSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Nhãn địa chỉ không được để trống')
    .max(80, 'Nhãn địa chỉ tối đa 80 ký tự')
    .optional()
    .default('Nhà riêng'),
  formattedAddress: z
    .string({ required_error: 'Vui lòng chọn địa chỉ từ Google Maps' })
    .trim()
    .min(5, 'Địa chỉ phải có ít nhất 5 ký tự')
    .max(500, 'Địa chỉ tối đa 500 ký tự'),
  detail: z
    .string()
    .trim()
    .max(255, 'Ghi chú địa chỉ tối đa 255 ký tự')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  latitude: z
    .number({
      required_error: 'Vui lòng chọn vị trí trên Google Maps (thiếu vĩ độ)',
      invalid_type_error: 'Vĩ độ không hợp lệ',
    })
    .finite('Vĩ độ không hợp lệ')
    .min(-90, 'Vĩ độ không hợp lệ')
    .max(90, 'Vĩ độ không hợp lệ'),
  longitude: z
    .number({
      required_error: 'Vui lòng chọn vị trí trên Google Maps (thiếu kinh độ)',
      invalid_type_error: 'Kinh độ không hợp lệ',
    })
    .finite('Kinh độ không hợp lệ')
    .min(-180, 'Kinh độ không hợp lệ')
    .max(180, 'Kinh độ không hợp lệ'),
  placeId: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  isDefault: z.boolean().optional(),
});

module.exports = { mapAddressSchema };
