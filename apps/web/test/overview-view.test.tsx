import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverviewView } from "../src/components/admin/overview-view";
import type { OverviewData } from "../src/lib/api/account";
import { messages } from "../src/lib/i18n/messages";

const m = messages.overview;
const counts = { DRAFT: 2, SCHEDULED: 1, PUBLISHED: 3, UNPUBLISHED: 0, TRASH: 4 };

describe("OverviewView", () => {
  it("shows the number of items in each state", () => {
    render(<OverviewView data={{ content: { counts, scheduled: [] }, alerts: [] }} />);
    const table = screen.getByRole("table");
    for (const [state, count] of [
      ["DRAFT", "2"],
      ["SCHEDULED", "1"],
      ["PUBLISHED", "3"],
      ["UNPUBLISHED", "0"],
      ["TRASH", "4"],
    ] as const) {
      const row = within(table).getByRole("row", { name: new RegExp(m.states[state]!) });
      expect(within(row).getByText(count)).toBeInTheDocument();
    }
  });

  it("says so when nothing is scheduled and nothing needs attention", () => {
    render(<OverviewView data={{ content: { counts, scheduled: [] }, alerts: [] }} />);
    expect(screen.getByText(m.scheduledNone)).toBeInTheDocument();
    expect(screen.getByText(m.attentionNone)).toBeInTheDocument();
  });

  it("lists what is scheduled with its kind and the time in the site time zone", () => {
    const data: OverviewData = {
      content: {
        counts,
        scheduled: [
          {
            id: "1",
            type: "PROJECT",
            title: "Rebrand launch",
            scheduledFor: "2026-12-31T08:00:00.000Z",
          },
        ],
      },
    };
    render(<OverviewView data={data} />);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Rebrand launch");
    expect(item).toHaveTextContent("(Project)");
    expect(item).toHaveTextContent("31 Dec 2026, 13:45"); // 08:00 UTC is 13:45 in Kathmandu
    expect(item.querySelector("time")).toHaveAttribute("datetime", "2026-12-31T08:00:00.000Z");
  });

  it("turns alerts into plain words, singular or plural, with a link to the log", () => {
    const data: OverviewData = {
      alerts: [
        {
          id: "security.account_locked",
          severity: "warning",
          count: 1,
          since: "x",
          latestAt: "2026-12-30T04:15:00.000Z",
        },
        { id: "security.sign_in_failed", severity: "info", count: 4, since: "x", latestAt: null },
        { id: "security.unknown_kind", severity: "info", count: 9, since: "x", latestAt: null },
      ],
    };
    render(<OverviewView data={data} />);
    expect(screen.getByText("Sign-in was locked once in the last 7 days.")).toBeInTheDocument();
    expect(screen.getByText("4 failed sign-ins in the last 7 days.")).toBeInTheDocument();
    expect(screen.queryByText(/unknown_kind|9/)).not.toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: m.seeLog });
    expect(links[0]).toHaveAttribute("href", "/admin/audit?action=auth.account_locked");
    expect(
      screen.getByText(/Latest: 30 Dec 2026, 09:60|Latest: 30 Dec 2026, 10:00/),
    ).toBeInTheDocument();
  });

  it("leaves out a part the role may not see", () => {
    render(<OverviewView data={{}} />);
    expect(screen.queryByText(m.contentTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(m.attentionTitle)).not.toBeInTheDocument();
  });
});
