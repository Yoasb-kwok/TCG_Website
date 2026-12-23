import type { OtpStore } from "@/lib/email-otp";
import { getPrisma } from "@/lib/prisma";

export function prismaOtpStore(): OtpStore {
  const prisma = getPrisma();
  return {
    async latest(email, purpose) {
      return prisma.emailOtp.findFirst({
        where: { email, purpose },
        orderBy: { createdAt: "desc" },
      });
    },
    async countSince(email, purpose, since) {
      return prisma.emailOtp.count({ where: { email, purpose, createdAt: { gte: since } } });
    },
    async create(row) {
      return prisma.emailOtp.create({ data: row });
    },
    async remove(id) {
      await prisma.emailOtp.deleteMany({ where: { id } });
    },
    async incrementAttempts(id) {
      await prisma.emailOtp.update({ where: { id }, data: { attempts: { increment: 1 } } });
    },
    async consume(id, at) {
      const result = await prisma.emailOtp.updateMany({
        where: { id, consumedAt: null },
        data: { consumedAt: at },
      });
      return result.count === 1;
    },
  };
}
