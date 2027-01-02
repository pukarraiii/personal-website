import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Breadcrumbs } from "../src/components/public/breadcrumbs";
import { JsonLd } from "../src/components/public/json-ld";
import { Picture } from "../src/components/public/picture";
import { PrimaryNav } from "../src/components/layout/primary-nav";
import { SiteFooter } from "../src/components/layout/site-footer";
import { SiteHeader } from "../src/components/layout/site-header";
import { isCurrentPath } from "../src/lib/nav";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  buildMetadata,
  personJsonLd,
  serializeJsonLd,
} from "../src/lib/seo";
import { sitemapEntries } from "../src/lib/sitemap-entries";
import { toSiteInfo } from "../src/lib/site-info";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

beforeEach(() => {
  pathname = "/";
});

const site = (over: Partial<ReturnType<typeof toSiteInfo>> = {}) => ({
  ...toSiteInfo(null, null),
  ...over,
});

describe("isCurrentPath (NAV-03)", () => {
  it("marks Home only on the home page", () => {
    expect(isCurrentPath("/", "/")).toBe(true);
    expect(isCurrentPath("/", "/about")).toBe(false);
  });
  it("keeps a section marked on the pages below it, not on look-alikes", () => {
    expect(isCurrentPath("/services", "/services")).toBe(true);
    expect(isCurrentPath("/services", "/services/web-design")).toBe(true);
    expect(isCurrentPath("/services", "/services-archive")).toBe(false);
    expect(isCurrentPath("/services/", "/services")).toBe(true);
  });
  it("never marks an outside address", () => {
    expect(isCurrentPath("https://example.com/", "/")).toBe(false);
  });
});

describe("PrimaryNav (NAV-01..06)", () => {
  const entries = [
    { label: "Home", path: "/" },
    { label: "Services", path: "/services" },
    { label: "Writing", path: "https://example.com/w" },
  ];

  it("marks the current page and opens outside links safely", () => {
    pathname = "/services/web";
    render(<PrimaryNav entries={entries} />);
    expect(screen.getByRole("link", { name: "Services" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    const outside = screen.getByRole("link", { name: /Writing/ });
    expect(outside).toHaveAttribute("rel", "noopener noreferrer");
    expect(outside).toHaveAttribute("target", "_blank");
  });

  it("collapses with a button that says whether the menu is open, and Escape closes it", async () => {
    const user = userEvent.setup();
    render(<PrimaryNav entries={entries} />);
    const button = await screen.findByRole("button", { name: "Menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  });

  it("renders nothing when the Owner has no menu", () => {
    const { container } = render(<PrimaryNav entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SiteHeader and SiteFooter (NAV-07, NAV-10)", () => {
  it("shows the brand mark and the name together, both linking home (NAV-01, NAV-02)", () => {
    render(
      <SiteHeader
        site={site({
          name: "Pukar",
          brandMark: {
            id: "m",
            kind: "IMAGE",
            mimeType: "image/png",
            url: "https://files.example/logo.png",
            width: 200,
            height: 80,
            alt: "Logo",
            decorative: false,
            caption: null,
            files: [],
          },
        })}
      />,
    );
    const home = screen.getByRole("link", { name: "Pukar, home" });
    expect(home).toHaveAttribute("href", "/");
    expect(home.querySelector("img")).toHaveAttribute("src", "https://files.example/logo.png");
    expect(home.textContent).toContain("Pukar");
  });

  it("shows the header button only when the Owner set one", () => {
    const { rerender } = render(<SiteHeader site={site()} />);
    expect(screen.queryByRole("link", { name: "Work with me" })).toBeNull();
    rerender(<SiteHeader site={site({ cta: { label: "Work with me", target: "/about" } })} />);
    expect(screen.getByRole("link", { name: "Work with me" })).toHaveAttribute("href", "/about");
  });

  it("shows only the contact, social and footer links that exist", () => {
    const { container, rerender } = render(<SiteFooter site={site()} />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.textContent).toMatch(/\u00a9 \d{4} Tarakhuk Pukar/);
    rerender(
      <SiteFooter
        site={site({
          contact: { email: "hello@example.test", phone: "+977 1 5550100", location: null },
          social: [{ label: "LinkedIn", url: "https://linkedin.example/in/x" }],
          menus: { primary: [], footer: [{ label: "Privacy", path: "/privacy", external: false }] },
        })}
      />,
    );
    expect(screen.getByRole("link", { name: "hello@example.test" })).toHaveAttribute(
      "href",
      "mailto:hello@example.test",
    );
    expect(screen.getByRole("link", { name: "+977 1 5550100" })).toHaveAttribute(
      "href",
      "tel:+97715550100",
    );
    const social = screen.getByRole("link", { name: /LinkedIn/ });
    expect(social).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });
});

describe("toSiteInfo", () => {
  it("falls back to the site name and an empty menu when the API cannot be read", () => {
    const info = toSiteInfo(null, null);
    expect(info.name).toBe("Tarakhuk Pukar");
    expect(info.menus).toEqual({ primary: [], footer: [] });
    expect(info.maintenanceMode).toBe(false);
  });
  it("takes the Owner's settings when present", () => {
    const info = toSiteInfo(
      {
        site: { name: "Pukar" },
        locale: { timeZone: "Asia/Kathmandu", workingDays: [], maintenanceMode: true },
        navigation: { cta: { label: "Hi", target: "/x" } },
      },
      null,
    );
    expect(info.name).toBe("Pukar");
    expect(info.maintenanceMode).toBe(true);
    expect(info.cta).toEqual({ label: "Hi", target: "/x" });
  });
});

describe("buildMetadata (SEO-01, SEO-03, SEO-04)", () => {
  it("builds canonical, Open Graph and X details from the Owner's words", () => {
    const meta = buildMetadata({
      title: "Web design",
      description: "  What I do  ",
      path: "/services/web-design",
      siteName: "Pukar",
    });
    expect(meta.title).toBe("Web design");
    expect(meta.description).toBe("What I do");
    expect(meta.alternates?.canonical).toBe(absoluteUrl("/services/web-design"));
    expect(meta.openGraph).toMatchObject({ siteName: "Pukar", title: "Web design" });
    expect(meta.twitter).toMatchObject({ card: "summary" });
    expect(meta.robots).toBeUndefined();
  });
  it("uses a large card with a picture and honours 'do not list'", () => {
    const meta = buildMetadata({
      title: "Hidden",
      path: "/hidden",
      siteName: "Pukar",
      noindex: true,
      image: {
        id: "1",
        kind: "IMAGE",
        mimeType: "image/jpeg",
        url: "https://files.example/a.jpg",
        width: 1200,
        height: 630,
        alt: "A desk",
        decorative: false,
        caption: null,
        files: [],
      },
    });
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(meta.openGraph).toMatchObject({
      images: [{ url: "https://files.example/a.jpg", alt: "A desk" }],
    });
  });
});

describe("JSON-LD (DSC)", () => {
  it("builds a person and a breadcrumb trail with positions", () => {
    expect(personJsonLd({ name: "Pukar", url: "https://x.test" })).toMatchObject({
      "@type": "Person",
      name: "Pukar",
    });
    const trail = breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Services", path: "/services" },
    ]) as { itemListElement: { position: number; item: string }[] };
    expect(trail.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(trail.itemListElement[1]!.item).toBe(absoluteUrl("/services"));
  });
  it("cannot be closed early by text from the Owner", () => {
    const text = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("<");
    const { container } = render(<JsonLd data={{ name: "</script>" }} />);
    expect(container.querySelector("script")?.textContent).not.toContain("</script>");
  });
});

describe("sitemapEntries (SEO-02)", () => {
  const item = (path: string | null, noindex = false, publishedAt: string | null = null) => ({
    type: "PAGE" as const,
    title: "t",
    slug: "s",
    content: { seo: { noindex } },
    publishedAt,
    path,
  });
  it("lists published, indexable addresses once, and leaves out the rest", () => {
    const entries = sitemapEntries([
      item("/", false, "2026-01-02T00:00:00.000Z"),
      item("/about"),
      item("/about"),
      item("/secret", true),
      item(null),
    ]);
    expect(entries.map((e) => e.url)).toEqual([absoluteUrl("/"), absoluteUrl("/about")]);
    expect(entries[0]!.lastModified?.toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("Picture and Breadcrumbs", () => {
  const media = {
    id: "1",
    kind: "IMAGE" as const,
    mimeType: "image/jpeg",
    url: "https://files.example/full.jpg",
    width: 1600,
    height: 900,
    alt: "A desk",
    decorative: false,
    caption: null,
    files: [
      { url: "https://files.example/w1200.webp", mimeType: "image/webp", width: 1200 },
      { url: "https://files.example/w480.webp", mimeType: "image/webp", width: 480 },
    ],
  };
  it("sets its size, widths and alternative text", () => {
    render(<Picture media={media} />);
    const img = screen.getByRole("img", { name: "A desk" });
    expect(img).toHaveAttribute("width", "1600");
    expect(img).toHaveAttribute("height", "900");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img.getAttribute("srcset")).toBe(
      "https://files.example/w480.webp 480w, https://files.example/w1200.webp 1200w",
    );
  });
  it("is hidden from assistive technology when decorative and eager when first on the page", () => {
    const { container } = render(
      <Picture media={{ ...media, decorative: true, alt: "" }} priority />,
    );
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "eager");
  });
  it("shows the trail with the last step as the page itself", () => {
    render(
      <Breadcrumbs
        trail={[
          { name: "Home", path: "/" },
          { name: "Services", path: "/services" },
          { name: "Web design", path: "/services/web-design" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Services" })).toHaveAttribute("href", "/services");
    expect(screen.queryByRole("link", { name: "Web design" })).toBeNull();
    expect(screen.getByText("Web design")).toHaveAttribute("aria-current", "page");
  });
});
