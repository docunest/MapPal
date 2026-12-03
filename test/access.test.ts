import { test } from "node:test";
import assert from "node:assert/strict";
import { loginLink, pickUser } from "../lib/agent/domain/access";

const users = [
  { id: "1", email: "lukas@example.com", name: "Lukas" },
  { id: "2", email: "partner@example.com", name: "Ieva" },
];

test("pickUser finds by email, name, unique part; asks who when unclear", () => {
  assert.equal((pickUser(users, "LUKAS@example.com") as { id: string }).id, "1");
  assert.equal((pickUser(users, "ieva") as { id: string }).id, "2");
  assert.equal((pickUser(users, "luk") as { id: string }).id, "1");
  assert.match((pickUser(users, "") as { error: string }).error, /Say who: Lukas, Ieva/);
  assert.match((pickUser(users, "zed") as { error: string }).error, /No user "zed"/);
  assert.equal((pickUser([users[0]], undefined) as { id: string }).id, "1");
});

test("loginLink is the magic-login URL on the same host", () => {
  assert.equal(loginLink("https://mappal.example.app", "abc_-1"), "https://mappal.example.app/api/magic-login?token=abc_-1");
});
