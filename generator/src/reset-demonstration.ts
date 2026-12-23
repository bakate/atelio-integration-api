import {
  type ApiKeyRequest,
  ApiKeyText,
  reissueApiKey,
} from "@atelio/api/api-keys";
import type { Database } from "@atelio/api/database";
import { z } from "zod";
import { DEMONSTRATION_SEED, loadDemonstration } from "./load-history.ts";

type ProductionApiKey = ApiKeyRequest & Readonly<{ secret: string }>;

export const PRODUCTION_API_KEYS: ReadonlyArray<ProductionApiKey> = [{
  secret: "DAIRY_BI_API_KEY",
  integrationClient: "Dairy BI",
  scopeNodeId: 2,
  permissions: ["tickets:read"],
}];

export type ReadSecret = (name: string) => string | undefined;

type KeyToIssue = ApiKeyRequest & Readonly<{ key: string }>;

const readKey = (
  { secret, ...request }: ProductionApiKey,
  readSecret: ReadSecret,
): KeyToIssue => {
  const key = ApiKeyText.safeParse(readSecret(secret));
  if (!key.success) {
    throw new Error(`${secret}: ${z.prettifyError(key.error)}`);
  }
  return { ...request, key: key.data };
};

export const resetDemonstration = async (
  database: Database,
  { today, readSecret }: Readonly<
    { today: Temporal.PlainDate; readSecret: ReadSecret }
  >,
): Promise<void> => {
  const keys = PRODUCTION_API_KEYS.map((productionKey) =>
    readKey(productionKey, readSecret)
  );
  await database.transaction(async (transaction) => {
    await loadDemonstration(transaction, { seed: DEMONSTRATION_SEED, today });
    for (const key of keys) {
      if (!await reissueApiKey(transaction, key)) {
        throw new Error(
          `The node ${key.scopeNodeId} of ${key.integrationClient}'s key is not in the seed's history.`,
        );
      }
    }
  });
};
