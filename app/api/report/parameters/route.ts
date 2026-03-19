import { NextRequest, NextResponse } from "next/server";
import { getCollection } from "@/app/lib/mongo/mongodb-serverMcp";
import { listObjectsByPrefixRaw } from "@/app/lib/minio-client";

// Collection name: report_parameter

const ALLOWED_TYPES = ["text", "table", "image", "mixed"] as const;

type ParamType = (typeof ALLOWED_TYPES)[number];

const IMAGE_KEY_PREFIX = "mcpServer/report_images/";

function cleanRelPath(raw: string) {
  return (raw || "")
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => !!s && s !== "." && s !== "..")
    .join("/");
}

function base64UrlEncode(input: string) {
  return Buffer.from(input, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function guessKindByName(name: string): "image" | "pdf" | "other" {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".gif") || lower.endsWith(".bmp")) return "image";
  return "other";
}

async function listImagePresetItems(q: string) {
  // Build a lightweight folder/file index from all objects under report_images/
  const objs = await listObjectsByPrefixRaw(IMAGE_KEY_PREFIX, true);
  const folderSet = new Set<string>();
  const fileSet = new Set<string>();

  for (const o of objs) {
    const rel = o.name.replace(IMAGE_KEY_PREFIX, "");
    if (!rel) continue;
    if (rel.endsWith("/")) continue;
    if (guessKindByName(rel) !== "image") continue;
    fileSet.add(rel);
    const segs = rel.split("/").filter(Boolean);
    if (segs.length > 1) {
      let acc = "";
      for (let i = 0; i < segs.length - 1; i++) {
        acc = acc ? `${acc}/${segs[i]}` : segs[i];
        folderSet.add(acc);
      }
    }
  }

  const kw = (q || "").trim().toLowerCase();
  const items: Array<{ _id: string; name: string; description?: string }> = [];

  // root folder as a preset
  items.push({ _id: `img_folder_${base64UrlEncode("")}`, name: "(全部图片)", description: "自动预设（根目录）" });

  Array.from(folderSet)
    .sort((a, b) => a.localeCompare(b))
    .forEach((p) => {
      const label = p;
      if (kw && !label.toLowerCase().includes(kw)) return;
      items.push({ _id: `img_folder_${base64UrlEncode(p)}`, name: label, description: "文件夹" });
    });

  Array.from(fileSet)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .forEach((rel) => {
      const label = rel;
      if (kw && !label.toLowerCase().includes(kw)) return;
      items.push({ _id: `img_file_${base64UrlEncode(rel)}`, name: label, description: "图片" });
    });

  return items.slice(0, 500);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = (searchParams.get("type") || "").trim();
    const q = (searchParams.get("q") || "").trim();

    // image presets are auto-generated from report_images folder structure
    if (type === "image") {
      const items = await listImagePresetItems(q);
      return NextResponse.json({ ok: true, items });
    }

    const filter: any = {};
    if (type && (ALLOWED_TYPES as readonly string[]).includes(type)) filter.type = type;
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
      ];
    }

    const col = await getCollection<any>("report_parameter");
    const items = await col.find(filter).sort({ updatedAt: -1 }).limit(200).toArray();
    return NextResponse.json({ ok: true, items });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
    }

    const type = String(body.type || "").trim() as ParamType;
    if (!(ALLOWED_TYPES as readonly string[]).includes(type)) {
      return NextResponse.json({ ok: false, error: "invalid type" }, { status: 400 });
    }

    if (type === "image") {
      return NextResponse.json({ ok: false, error: "image 参数预设已改为从图片目录自动生成，不支持手动创建" }, { status: 400 });
    }

    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ ok: false, error: "missing name" }, { status: 400 });

    const description = String(body.description || "");
    const value = body.value;

    const col = await getCollection<any>("report_parameter");
    const existed = await col.findOne({ type, name });
    if (existed?._id) {
      return NextResponse.json({ ok: false, error: "duplicate name" }, { status: 409 });
    }
    const now = new Date();
    const doc = {
      type,
      name,
      description,
      value,
      createdAt: now,
      updatedAt: now,
    };

    const r = await col.insertOne(doc as any);
    return NextResponse.json({ ok: true, id: r.insertedId, item: { _id: r.insertedId, ...doc } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "db error" }, { status: 500 });
  }
}
