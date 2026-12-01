import mongoose, { Document, Schema } from 'mongoose';

export interface IWebhookDelivery extends Document {
  deliveryId: string;
  event: string;
  processedAt: Date;
}

const webhookDeliverySchema = new Schema<IWebhookDelivery>(
  {
    deliveryId: { type: String, required: true, unique: true, index: true },
    event: { type: String, required: true },
    processedAt: { type: Date, default: Date.now, expires: 7 * 24 * 3600 }, // 7 days TTL
  },
  { timestamps: false }
);

export default mongoose.models.WebhookDelivery ||
  mongoose.model<IWebhookDelivery>('WebhookDelivery', webhookDeliverySchema);
