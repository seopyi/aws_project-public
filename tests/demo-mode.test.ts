import assert from "node:assert/strict";
import test from "node:test";
import { lookupC002 } from "@/lib/integrations/mfds-c002";
import { lookupMenuGen } from "@/lib/integrations/rda-menugen";
import { analyzeMenu } from "@/lib/scan";

test("fixture 모드는 API 키와 관계없이 고정 데이터를 사용한다", async () => {
  const previousRda = process.env.RDA_MENUGEN_API_KEY;
  const previousMfds = process.env.MFDS_API_KEY;
  process.env.RDA_MENUGEN_API_KEY = "configured-but-unused";
  process.env.MFDS_API_KEY = "configured-but-unused";
  try {
    const [menuGen, c002] = await Promise.all([
      lookupMenuGen("해물파전", "fixture"),
      lookupC002(["간장"], "fixture"),
    ]);
    assert.equal(menuGen.status.mode, "fixture");
    assert.equal(menuGen.status.healthy, true);
    assert.ok(menuGen.dishes.length > 0);
    assert.equal(c002.status.mode, "fixture");
    assert.equal(c002.status.healthy, true);
    assert.ok(c002.rows.length > 0);
  } finally {
    if (previousRda === undefined) delete process.env.RDA_MENUGEN_API_KEY;
    else process.env.RDA_MENUGEN_API_KEY = previousRda;
    if (previousMfds === undefined) delete process.env.MFDS_API_KEY;
    else process.env.MFDS_API_KEY = previousMfds;
  }
});

test("live 모드는 키가 없을 때 fixture로 조용히 대체하지 않는다", async () => {
  const previousRda = process.env.RDA_MENUGEN_API_KEY;
  const previousMfds = process.env.MFDS_API_KEY;
  delete process.env.RDA_MENUGEN_API_KEY;
  delete process.env.MFDS_API_KEY;
  try {
    const [menuGen, c002] = await Promise.all([
      lookupMenuGen("해물파전", "live"),
      lookupC002(["간장"], "live"),
    ]);
    assert.equal(menuGen.status.mode, "live");
    assert.equal(menuGen.status.healthy, false);
    assert.deepEqual(menuGen.dishes, []);
    assert.match(menuGen.status.message, /API_KEY/);
    assert.equal(c002.status.mode, "live");
    assert.equal(c002.status.healthy, false);
    assert.deepEqual(c002.rows, []);
    assert.match(c002.status.message, /API_KEY/);
  } finally {
    if (previousRda === undefined) delete process.env.RDA_MENUGEN_API_KEY;
    else process.env.RDA_MENUGEN_API_KEY = previousRda;
    if (previousMfds === undefined) delete process.env.MFDS_API_KEY;
    else process.env.MFDS_API_KEY = previousMfds;
  }
});

test("scan 모드는 fixture와 live를 요청 단위로 강제한다", {
  skip: !(process.env.DATABASE_URL || process.env.PGHOST),
}, async () => {
  const fixture = await analyzeMenu(undefined, "fixture");
  assert.equal(fixture.mode, "fixture");
  assert.equal(fixture.scanner, "fixture");
  assert.ok(fixture.menus.length > 0);
  assert.equal(fixture.menus.some((menu) => menu.id.startsWith("scan-")), false);
  await assert.rejects(() => analyzeMenu(undefined, "live"), /SCAN_IMAGE_REQUIRED/);
});
