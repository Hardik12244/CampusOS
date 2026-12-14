-- AlterTable: Allow clientRequestFeePaise to be NULL ("Price TBD") at launch
ALTER TABLE "monetisation_configs"
  ALTER COLUMN "clientRequestFeePaise" DROP NOT NULL,
  ALTER COLUMN "clientRequestFeePaise" DROP DEFAULT;

-- Reset default unlaunched fee from 500 paise to NULL (TBD)
UPDATE "monetisation_configs"
SET "clientRequestFeePaise" = NULL
WHERE "id" = 'default'
  AND "launchModeEnabled" = false
  AND "clientRequestFeePaise" = 500;

-- Keep Client Future Request Pass aligned as TBD while launch pricing is undecided
UPDATE "plan_definitions"
SET
  "pricePaise" = NULL,
  "description" = 'Future pay-per-request platform fee charged only when posting a new assignment request — never per bid or message.',
  "features" = ARRAY[
    'Pay-per-request pricing to be finalized (currently ₹0 during Free Launch)',
    'No charges per bid received or direct messages',
    'Disabled while CampusOS Free Launch is active'
  ]
WHERE "id" = 'client_per_request'
  AND "isAvailableForPurchase" = false;
