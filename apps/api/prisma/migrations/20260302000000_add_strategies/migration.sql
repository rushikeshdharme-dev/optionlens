CREATE TYPE "StrategyPreset" AS ENUM ('BULL_CALL_SPREAD', 'LONG_STRADDLE', 'IRON_CONDOR');
CREATE TYPE "PositionSide" AS ENUM ('BUY', 'SELL');
CREATE TYPE "ContractType" AS ENUM ('CE', 'PE');

CREATE TABLE "Strategy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "preset" "StrategyPreset",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Strategy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StrategyLeg" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "side" "PositionSide" NOT NULL,
    "type" "ContractType" NOT NULL,
    "strike" DOUBLE PRECISION NOT NULL,
    "lots" INTEGER NOT NULL,
    "entryPrice" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "StrategyLeg_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Strategy_userId_createdAt_idx" ON "Strategy"("userId", "createdAt");
CREATE INDEX "StrategyLeg_strategyId_idx" ON "StrategyLeg"("strategyId");
ALTER TABLE "Strategy" ADD CONSTRAINT "Strategy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StrategyLeg" ADD CONSTRAINT "StrategyLeg_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
