import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const SAMPLE_DECISIONS = [
  {
    decisionId: "DEC_seed_c1001",
    customerRef: "C1001",
    decision: "nudge",
    reasonCodes: ["ELIGIBLE_FOR_REACTIVATION"],
    recommendedAction: "SEND_REACTIVATION_MESSAGE",
    approvalRequired: true,
    contractVersion: "1.0",
    status: "PENDING_APPROVAL",
  },
  {
    decisionId: "DEC_seed_c1002",
    customerRef: "C1002",
    decision: "nudge",
    reasonCodes: ["CART_ABANDONED_24H", "HIGH_LTV_SEGMENT"],
    recommendedAction: "SEND_CART_REMINDER",
    approvalRequired: true,
    contractVersion: "1.0",
    status: "PENDING_APPROVAL",
  },
];

async function main() {
  for (const item of SAMPLE_DECISIONS) {
    await prisma.decision.upsert({
      where: { decisionId: item.decisionId },
      update: {},
      create: item,
    });
  }
  console.log(`Seeded ${SAMPLE_DECISIONS.length} sample decisions (idempotent).`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
