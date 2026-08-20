import assert from "node:assert/strict";
import test from "node:test";
import {
  getConfiguredStudioOwner,
  isConfiguredStudioOwner,
} from "../lib/studio-owner.ts";

test("studio access fails closed when no owner is configured", () => {
  const owner = getConfiguredStudioOwner({});
  assert.equal(owner, null);
  assert.equal(
    isConfiguredStudioOwner({ userId: "visitor", email: "visitor@example.com" }, owner),
    false,
  );
});

test("studio owner values are normalized before matching", () => {
  const owner = getConfiguredStudioOwner({
    STUDIO_OWNER_USER_ID: "  account-user-id  ",
    STUDIO_OWNER_EMAIL: "  owner@example.com  ",
  });

  assert.deepEqual(owner, {
    userId: "account-user-id",
    email: "owner@example.com",
  });
  assert.equal(
    isConfiguredStudioOwner(
      { userId: "account-user-id", email: "OWNER@EXAMPLE.COM" },
      owner,
    ),
    true,
  );
  assert.equal(
    isConfiguredStudioOwner(
      { userId: "another-user", email: "owner@example.com" },
      owner,
    ),
    false,
  );
  assert.equal(
    isConfiguredStudioOwner(
      { userId: "account-user-id", email: "other@example.com" },
      owner,
    ),
    false,
  );
});

test("owner email is optional but owner id is required", () => {
  assert.deepEqual(
    getConfiguredStudioOwner({ STUDIO_OWNER_USER_ID: "account-user-id" }),
    { userId: "account-user-id", email: null },
  );
  assert.equal(
    getConfiguredStudioOwner({ STUDIO_OWNER_USER_ID: "   " }),
    null,
  );
  assert.equal(
    isConfiguredStudioOwner(
      { userId: "account-user-id", email: "any@example.com" },
      { userId: "account-user-id", email: null },
    ),
    true,
  );
});
