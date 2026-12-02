import { ProviderDriverKind, type ServerProviderSkill } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { ComposerCommandItem } from "./ComposerCommandMenu";
import {
  searchSlashCommandItems,
  slashCommandItemsForPromptPosition,
} from "./composerSlashCommandSearch";

type SlashSearchItem = Extract<
  ComposerCommandItem,
  { type: "slash-command" | "provider-slash-command" | "skill" }
>;

const antigravity = ProviderDriverKind.make("antigravity");

function makeSkill(
  name: string,
  overrides: Partial<ServerProviderSkill> = {},
): ServerProviderSkill {
  return {
    name,
    path: `/skills/${name}/SKILL.md`,
    enabled: true,
    ...overrides,
  };
}

function makeSkillItem(
  name: string,
  overrides: Partial<ServerProviderSkill> = {},
): SlashSearchItem {
  const skill = makeSkill(name, overrides);
  return {
    id: `skill:${antigravity}:${name}`,
    type: "skill",
    provider: antigravity,
    skill,
    label: `/skill:${name}`,
    description: skill.shortDescription ?? skill.description ?? "",
  };
}

function makeProviderCommandItem(
  name: string,
  description = "Run provider command",
): SlashSearchItem {
  return {
    id: `provider-slash-command:${antigravity}:${name}`,
    type: "provider-slash-command",
    provider: antigravity,
    command: { name, description },
    label: `/${name}`,
    description,
  };
}

describe("searchSlashCommandItems", () => {
  it("breaks score ties as built-in slash-command, then skill, then provider-slash-command", () => {
    const items: SlashSearchItem[] = [
      makeProviderCommandItem("modal", "Provider command"),
      makeSkillItem("modes", { description: "Skill command" }),
      {
        id: "slash:model",
        type: "slash-command",
        command: "model",
        label: "/model",
        description: "Switch response model for this thread",
      },
    ];

    expect(searchSlashCommandItems(items, "mod").map((item) => item.id)).toEqual([
      "slash:model",
      `skill:${antigravity}:modes`,
      `provider-slash-command:${antigravity}:modal`,
    ]);
  });

  it("ranks tied skill matches ahead of provider commands even when provider name sorts earlier", () => {
    const items: SlashSearchItem[] = [
      makeProviderCommandItem("retest", "Re-run checks"),
      makeSkillItem("review", { description: "Code review" }),
    ];

    expect(searchSlashCommandItems(items, "re").map((item) => item.id)).toEqual([
      `skill:${antigravity}:review`,
      `provider-slash-command:${antigravity}:retest`,
    ]);
  });

  it("matches /skill, /skill:, and /skill:<name> and prefers skills over a provider /skill command", () => {
    const items: SlashSearchItem[] = [
      makeProviderCommandItem("skill", "Native skill command"),
      makeProviderCommandItem("plan", "Create a plan"),
      makeSkillItem("deploy", { shortDescription: "Deploy service" }),
      makeSkillItem("review", { shortDescription: "Review diff" }),
    ];

    expect(searchSlashCommandItems(items, "/skill").map((item) => item.id)).toEqual([
      `skill:${antigravity}:deploy`,
      `skill:${antigravity}:review`,
      `provider-slash-command:${antigravity}:skill`,
    ]);
    expect(searchSlashCommandItems(items, "/skill:").map((item) => item.id)).toEqual([
      `skill:${antigravity}:deploy`,
      `skill:${antigravity}:review`,
    ]);
    expect(searchSlashCommandItems(items, "/skill:rev").map((item) => item.id)).toEqual([
      `skill:${antigravity}:review`,
    ]);
  });

  it("keeps skills and /model mid-prompt while hiding provider commands and message-start built-ins", () => {
    const items: SlashSearchItem[] = [
      {
        id: "slash:model",
        type: "slash-command",
        command: "model",
        label: "/model",
        description: "Switch response model for this thread",
      },
      {
        id: "slash:clear",
        type: "slash-command",
        command: "clear",
        label: "/clear",
        description: "Start a fresh session",
      },
      makeSkillItem("review"),
      makeProviderCommandItem("plan", "Create a plan"),
    ];

    expect(slashCommandItemsForPromptPosition(items, false).map((item) => item.id)).toEqual([
      "slash:model",
      `skill:${antigravity}:review`,
    ]);
  });
});
