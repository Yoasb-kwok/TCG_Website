-- 店賽遊戲類型，存遊戲主題代碼（例如 pokemon）。
-- 只新增 nullable 欄位，現有賽事保持 NULL，不改動任何資料。
ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "game" TEXT;
