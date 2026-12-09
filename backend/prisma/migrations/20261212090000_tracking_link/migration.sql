-- v1.7: optional courier tracking link on an order item
ALTER TABLE "OrderItem" ADD COLUMN "trackingUrl" TEXT;
