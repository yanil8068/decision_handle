import { Router } from "express";
import { prisma } from "../db/prisma.js";

const router = Router();

router.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: "degraded",
      database: "disconnected",
      error: err?.message || "Database health check failed",
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
