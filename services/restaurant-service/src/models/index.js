const { Schema, model } = require('mongoose');

const toJSON = {
  virtuals: true,
  versionKey: false,
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    return ret;
  },
};

const restaurantSchema = new Schema(
  {
    ownerId: { type: String, required: true, index: true }, // UUID từ Auth Service
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    address: { type: String, required: true },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    placeId: { type: String, default: null },
    phone: { type: String },
    imageUrl: { type: String },
    cuisines: { type: [String], default: [], index: true },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 15000, min: 0 },
    minOrder: { type: Number, default: 0, min: 0 },
    estimatedDeliveryMinutes: { type: Number, default: 30 },
    isOpen: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'suspended'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true, toJSON },
);

const menuItemSchema = new Schema(
  {
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    imageUrl: { type: String },
    category: { type: String, default: 'Khác' },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON },
);

module.exports = {
  Restaurant: model('Restaurant', restaurantSchema),
  MenuItem: model('MenuItem', menuItemSchema),
};
