-- AlterTable
ALTER TABLE "colleges" ADD COLUMN     "university" TEXT;

-- CreateIndex
CREATE INDEX "colleges_isActive_shortName_idx" ON "colleges"("isActive", "shortName");

-- CreateIndex
CREATE INDEX "colleges_isActive_university_idx" ON "colleges"("isActive", "university");

-- CreateIndex
CREATE INDEX "colleges_isActive_city_idx" ON "colleges"("isActive", "city");

-- CreateIndex
CREATE INDEX "colleges_isActive_state_idx" ON "colleges"("isActive", "state");
