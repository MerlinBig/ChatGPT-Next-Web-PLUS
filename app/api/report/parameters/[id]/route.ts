import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { listObjectsByPrefixRaw } from "@/app/lib/minio-client";

const ALLOWED_TYPES = ["text", "table", "image", "mixed"] as const;

type ParamType = (typeof ALLOWED_TYPES)[number];

const IMAGE_KEY_PREFIX = "mcpServer/report_images/";

function base64UrlDecode(input: string) {
  const s = (input || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s + pad, "base64").toString("utf8");
}

function guessKindByName(name: string): "image" | "pdf" | "other" {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")) return "image";
  return "other";
}

async function buildImagePresetValueFromFolder(folderRel: string) {
  const prefix = folderRel ? `${IMAGE_KEY_PREFIX}${folderRel.replace(/\\/g, "/").replace(/\/+$/g, "")}/` : IMAGE_KEY_PREFIX;
  const objs = await listObjectsByPrefixRaw(prefix, true);
  const out: Array<{ key: string; value: Array<{ path: string }> }> = [];
  for (const o of objs) {
    const rel = o.name.replace(prefix, "");
    if (!rel) continue;
    if (rel.endsWith("/")) continue;
    if (guessKindByName(rel) !== "image") continue;
    const key = folderRel ? `${folderRel.replace(/\\/g, "/").replace(/\/+$/g, "")}/${rel}` : rel;
    out.push({ key, value: [{ path: o.name }] });
  }
  out.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  return out;
}

async function buildImagePresetValueFromFile(fileRel: string) {
  const rel = (fileRel || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!rel) return [];
  if (guessKindByName(rel) !== "image") return [];
  const objectName = `${IMAGE_KEY_PREFIX}${rel}`;
  return [{ key: rel, value: [{ path: objectName }] }];
}

function isVirtualImageId(id: string) {
  return typeof id === "string" && (id.startsWith("img_folder_") || id.startsWith("img_file_"));
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;

    // Virtual image presets generated from report_images folder structure
    if (isVirtualImageId(id)) {
      if (id.startsWith("img_folder_")) {
        const folderRel = base64UrlDecode(id.replace(/^img_folder_/, ""));
        const value = await buildImagePresetValueFromFolder(folderRel);
        const item = {
          _id: id,
          type: "image" as const,
          name: folderRel ? folderRel : "(全部图片)",
          description: folderRel ? "文件夹" : "自动预设（根目录）",
          value,
        };
        return NextResponse.json({ ok: true, item });
      }
      if (id.startsWith("img_file_")) {
        const fileRel = base64UrlDecode(id.replace(/^img_file_/, ""));
        const value = await buildImagePresetValueFromFile(fileRel);
        const item = {
          _id: id,
          type: "image" as const,
          name: fileRel,
          description: "图片",
          value,
        };
        return NextResponse.json({ ok: true, item });
      }
    }

    const col = await getCollection<any>("report_parameter");
    const item = await col.findOne({ _id: new ObjectId(id) });
    if (!item) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true, item });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;

    if (isVirtualImageId(id)) {
      return NextResponse.json({ ok: false, error: "image 参数预设已改为自动生成，不支持修改" }, { status: 400 });
    }

    const body = await req.json();

    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
    }

    const update: any = { updatedAt: new Date() };
    const col = await getCollection<any>("report_parameter");
    const current = await col.findOne({ _id: new ObjectId(id) });
    if (!current) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    if (typeof body.type === "string") {
      const t = body.type.trim() as ParamType;
      if (!(ALLOWED_TYPES as readonly string[]).includes(t)) {
        return NextResponse.json({ ok: false, error: "invalid type" }, { status: 400 });
      }
      update.type = t;
    }

    if (typeof body.name === "string") {
      const name = body.name.trim();
      if (!name) return NextResponse.json({ ok: false, error: "missing name" }, { status: 400 });
      update.name = name;
    }

    if (typeof body.description === "string") update.description = body.description;
    if ("value" in body) update.value = body.value;

    const nextType = typeof update.type === "string" ? update.type : current.type;
    const nextName = typeof update.name === "string" ? update.name : current.name;
    if (String(nextType || "") && String(nextName || "")) {
      const dup = await col.findOne({ type: nextType, name: nextName, _id: { $ne: new ObjectId(id) } });
      if (dup?._id) {
        return NextResponse.json({ ok: false, error: "duplicate name" }, { status: 409 });
      }
    }

    const r = await col.updateOne({ _id: new ObjectId(id) }, { $set: update });
    return NextResponse.json({ ok: true, matched: r.matchedCount, modified: r.modifiedCount });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;

    if (isVirtualImageId(id)) {
      return NextResponse.json({ ok: false, error: "image 参数预设已改为自动生成，不支持删除" }, { status: 400 });
    }

    const col = await getCollection<any>("report_parameter");
    const r = await col.deleteOne({ _id: new ObjectId(id) });
    return NextResponse.json({ ok: true, deleted: r.deletedCount });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
