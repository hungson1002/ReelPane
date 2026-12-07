"""Generate ultra-minimalist monochrome icon assets and build huxon.reelpane .vsix."""
import json
import math
import os
import zipfile
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def generate_icon(icon_path: str, media_icon_path: str | None = None) -> None:
    from PIL import Image, ImageDraw

    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # 1. Subtle vertical matte obsidian gradient inside crisp rounded-square tile
    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gpx = grad.load()
    for y in range(S):
        t = y / (S - 1)
        r = int(round(28 * (1 - t) + 12 * t))
        g = int(round(28 * (1 - t) + 12 * t))
        b = int(round(32 * (1 - t) + 15 * t))
        for x in range(S):
            gpx[x, y] = (r, g, b, 255)

    mask = Image.new("L", (S, S), 0)
    mdraw = ImageDraw.Draw(mask)
    pad = 56
    rad = 228
    mdraw.rounded_rectangle([pad, pad, S - pad, S - pad], radius=rad, fill=255)
    img.paste(grad, (0, 0), mask)

    # Hairline monochrome border
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle(
        [pad, pad, S - pad, S - pad],
        radius=rad,
        outline=(255, 255, 255, 34),
        width=10,
    )

    # 2. Optically centered crisp pure-white rounded Play mark
    cx, cy = S * 0.5 + 26, S * 0.5
    R = 232
    pts = [
        (cx - R * 0.72, cy - R * 0.88),
        (cx - R * 0.72, cy + R * 0.88),
        (cx + R * 0.94, cy),
    ]
    corner_r = 46

    def unit(vx: float, vy: float) -> tuple[float, float]:
        length = math.hypot(vx, vy)
        return (vx / length, vy / length)

    inset_pts = []
    for i in range(3):
        p_prev = pts[(i - 1) % 3]
        p_curr = pts[i]
        p_next = pts[(i + 1) % 3]
        u1 = unit(p_prev[0] - p_curr[0], p_prev[1] - p_curr[1])
        u2 = unit(p_next[0] - p_curr[0], p_next[1] - p_curr[1])
        bx, by = unit(u1[0] + u2[0], u1[1] + u2[1])
        dot = u1[0] * u2[0] + u1[1] * u2[1]
        half_ang = math.acos(max(-1.0, min(1.0, dot))) * 0.5
        dist = corner_r / max(0.2, math.sin(half_ang))
        inset_pts.append((p_curr[0] + bx * dist, p_curr[1] + by * dist))

    white = (248, 248, 250, 255)
    draw.polygon(inset_pts, fill=white)
    for ix, iy in inset_pts:
        draw.ellipse([ix - corner_r, iy - corner_r, ix + corner_r, iy + corner_r], fill=white)
    for i in range(3):
        p1 = inset_pts[i]
        p2 = inset_pts[(i + 1) % 3]
        ux, uy = unit(p2[0] - p1[0], p2[1] - p1[1])
        nx, ny = -uy * corner_r, ux * corner_r
        midx, midy = (p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5
        if (midx + nx - cx) ** 2 + (midy + ny - cy) ** 2 < (midx - nx - cx) ** 2 + (midy - ny - cy) ** 2:
            nx, ny = -nx, -ny
        draw.polygon([p1, p2, (p2[0] + nx, p2[1] + ny), (p1[0] + nx, p1[1] + ny)], fill=white)

    final_img = img.resize((128, 128), Image.Resampling.LANCZOS)
    final_img.save(icon_path, "PNG")
    if media_icon_path:
        os.makedirs(os.path.dirname(media_icon_path), exist_ok=True)
        final_img.save(media_icon_path, "PNG")


def build_vsix() -> str:
    icon_path = os.path.join(ROOT, "icon.png")
    media_icon_path = os.path.join(ROOT, "media", "icon-128.png")
    generate_icon(icon_path, media_icon_path)

    with open(os.path.join(ROOT, "package.json"), "r", encoding="utf-8") as f:
        pkg = json.load(f)

    publisher = pkg["publisher"]
    name = pkg["name"]
    version = pkg["version"]
    display_name = pkg.get("displayName", name)
    description = pkg.get("description", "")
    categories = ",".join(pkg.get("categories", ["Other"]))
    tags = ",".join(pkg.get("keywords", []))
    engine = pkg.get("engines", {}).get("vscode", "^1.80.0")
    repo_url = (pkg.get("repository") or {}).get("url", "")
    homepage = pkg.get("homepage", "")
    bugs_url = (pkg.get("bugs") or {}).get("url", "")
    banner = pkg.get("galleryBanner") or {}
    banner_color = banner.get("color", "#171819")
    banner_theme = banner.get("theme", "dark")

    vsix_name = f"{publisher}-{name}-{version}.vsix"
    vsix_path = os.path.join(ROOT, vsix_name)

    content_types_xml = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".md" ContentType="text/markdown"/>
  <Default Extension=".png" ContentType="image/png"/>
  <Default Extension=".txt" ContentType="text/plain"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>
"""

    manifest_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{escape(name)}" Version="{escape(version)}" Publisher="{escape(publisher)}"/>
    <DisplayName>{escape(display_name)}</DisplayName>
    <Description xml:space="preserve">{escape(description)}</Description>
    <Tags>{escape(tags)}</Tags>
    <Categories>{escape(categories)}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{escape(engine)}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/>
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.EnabledApiProposals" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="{escape(repo_url)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="{escape(repo_url)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="{escape(repo_url)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="{escape(bugs_url)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="{escape(homepage)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Home" Value="{escape(homepage)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Branding.Color" Value="{escape(banner_color)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Branding.Theme" Value="{escape(banner_theme)}"/>
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true"/>
      <Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free"/>
    </Properties>
    <License>extension/LICENSE.txt</License>
    <Icon>extension/icon.png</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true"/>
  </Assets>
</PackageManifest>
"""

    files_to_pack = [
        ("package.json", "extension/package.json"),
        ("README.md", "extension/README.md"),
        ("README.vi.md", "extension/README.vi.md"),
        ("CHANGELOG.md", "extension/CHANGELOG.md"),
        ("LICENSE", "extension/LICENSE.txt"),
        ("icon.png", "extension/icon.png"),
        (os.path.join("src", "extension.js"), "extension/src/extension.js"),
        (os.path.join("src", "mediaServer.js"), "extension/src/mediaServer.js"),
        (os.path.join("src", "webviewHtml.js"), "extension/src/webviewHtml.js"),
    ]

    allowed_exts = {".json", ".js", ".md", ".png", ".txt", ".vsixmanifest"}
    with zipfile.ZipFile(vsix_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml.encode("utf-8"))
        zf.writestr("extension.vsixmanifest", manifest_xml.encode("utf-8"))
        for rel_src, arc_name in files_to_pack:
            abs_src = os.path.join(ROOT, rel_src)
            if os.path.exists(abs_src):
                ext = os.path.splitext(arc_name)[1].lower()
                if ext not in allowed_exts:
                    raise ValueError(f"Unmapped OPC extension in VSIX entry: {arc_name}")
                zf.write(abs_src, arc_name)

    with zipfile.ZipFile(vsix_path, "r") as zf:
        for member in zf.namelist():
            if member == "[Content_Types].xml":
                continue
            ext = os.path.splitext(member)[1].lower()
            if ext not in allowed_exts:
                raise ValueError(f"VSIX OPC validation failed for {member}")

    size_kb = os.path.getsize(vsix_path) / 1024
    print(f"BUILT_VSIX={vsix_path} ({size_kb:.1f} KB)")
    return vsix_path


if __name__ == "__main__":
    build_vsix()
