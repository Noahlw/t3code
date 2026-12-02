import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  EnvironmentId,
  ProviderDriverKind,
  ThreadId,
  type ServerProviderSkill,
  type ServerProviderSlashCommand,
} from "@t3tools/contracts";

vi.mock("gt-react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("gt-react")>();
  return {
    ...actual,
    useGT:
      () =>
      (strings: TemplateStringsArray, ...values: unknown[]) =>
        strings.reduce((acc, part, index) => {
          const value = values[index];
          const formatted =
            value && typeof value === "object"
              ? Object.values(value as Record<string, unknown>).join(", ")
              : (value ?? "");
          return `${acc}${part}${String(formatted)}`;
        }, ""),
    useMessages: () => (value: unknown) => String(value),
  };
});

vi.mock("@effect/atom-react", () => ({
  useAtomValue: () => false,
}));

vi.mock("~/state/entities", () => ({
  useProjects: () => [],
  useVisibleThreadShells: () => [],
}));

vi.mock("~/state/environments", () => ({
  useEnvironmentIdentities: () => [],
  useEnvironmentMachines: () => new Map(),
}));

vi.mock("~/state/peerLinks", () => ({
  offersLinkedEnvironmentsAtom: () => ({}),
}));

vi.mock("~/state/pullRequests", () => ({
  pullRequestEnvironment: { detail: () => null },
  usePullRequestList: () => ({ data: null, error: null, isPending: false }),
}));

vi.mock("~/state/query", () => ({
  useEnvironmentQuery: () => ({ data: null, isPending: false }),
}));

vi.mock("~/state/queries", () => ({
  useComposerPathSearch: () => ({ entries: [], isPending: false, searchedTarget: null }),
  useDebouncedValue: <T,>(value: T) => value,
  useThreadSearch: () => undefined,
}));

import { useComposerMenuItems } from "./useComposerMenuItems";

const antigravity = ProviderDriverKind.make("antigravity");

function runHook(
  overrides: Partial<Parameters<typeof useComposerMenuItems>[0]> = {},
): ReturnType<typeof useComposerMenuItems> {
  let result: ReturnType<typeof useComposerMenuItems> | undefined;
  function Probe() {
    result = useComposerMenuItems({
      composerTrigger: { kind: "slash-command", query: "", rangeStart: 0, rangeEnd: 1 },
      environmentId: EnvironmentId.make("env-1"),
      linkedEnvironments: new Map(),
      gitCwd: "/workspace",
      activeThreadId: ThreadId.make("thread-1"),
      pullRequestProjectId: null,
      pullRequestRepository: null,
      threadPullRequests: undefined,
      sideChatAvailable: true,
      sideChatDisabledReason: null,
      freshSessionAvailable: true,
      compactSlashCommandAvailable: true,
      selectedProvider: antigravity,
      selectedProviderSkills: [],
      selectedProviderSlashCommands: [],
      showSkillsInSlashMenu: true,
      workspaceSkillsScanning: false,
      questionAttachmentTarget: null,
      modelMentions: { instanceEntries: [], modelOptionsByInstance: new Map() },
      ...overrides,
    });
    return null;
  }

  renderToStaticMarkup(<Probe />);
  if (!result) {
    throw new Error("Expected useComposerMenuItems to return a result");
  }
  return result;
}

const sampleSkills: ReadonlyArray<ServerProviderSkill> = [
  {
    name: "deploy",
    path: "/skills/deploy/SKILL.md",
    enabled: true,
    shortDescription: "Deploy app",
  },
  { name: "review", path: "/skills/review/SKILL.md", enabled: true, shortDescription: "Review PR" },
];

const antigravityCommands: ReadonlyArray<ServerProviderSlashCommand> = [
  { name: "plan", description: "Create a plan", input: { hint: "What to plan" } },
  { name: "compact", description: "Compact conversation" },
  { name: "clear", description: "Clear conversation" },
  { name: "logout", description: "Sign out of Google" },
];

describe("useComposerMenuItems slash command ordering and collisions", () => {
  it("lists built-in commands first, then skills, then provider commands on empty /", () => {
    const { items } = runHook({
      selectedProviderSkills: sampleSkills,
      selectedProviderSlashCommands: antigravityCommands,
    });

    expect(items.map((item) => item.id)).toEqual([
      "slash:model",
      "slash:side",
      "slash:btw",
      "slash:clear",
      `skill:${antigravity}:deploy`,
      `skill:${antigravity}:review`,
      `provider-slash-command:${antigravity}:plan`,
      `provider-slash-command:${antigravity}:compact`,
      `provider-slash-command:${antigravity}:logout`,
    ]);
  });

  it("ranks tied skills ahead of provider commands for filtered / queries", () => {
    const { items } = runHook({
      composerTrigger: { kind: "slash-command", query: "rev", rangeStart: 0, rangeEnd: 4 },
      selectedProviderSkills: [{ name: "review", path: "/skills/review/SKILL.md", enabled: true }],
      selectedProviderSlashCommands: [{ name: "revert", description: "Revert changes" }],
    });

    expect(items.map((item) => item.id)).toEqual([
      `skill:${antigravity}:review`,
      `provider-slash-command:${antigravity}:revert`,
    ]);
  });

  it("keeps Antigravity native /plan while gating /compact and replacing provider /clear with built-in /clear", () => {
    const whenFreshAndCompactable = runHook({
      freshSessionAvailable: true,
      compactSlashCommandAvailable: true,
      selectedProviderSlashCommands: antigravityCommands,
    });
    expect(whenFreshAndCompactable.items.map((item) => item.id)).toEqual([
      "slash:model",
      "slash:side",
      "slash:btw",
      "slash:clear",
      `provider-slash-command:${antigravity}:plan`,
      `provider-slash-command:${antigravity}:compact`,
      `provider-slash-command:${antigravity}:logout`,
    ]);

    const whenNotFreshOrCompactable = runHook({
      freshSessionAvailable: false,
      compactSlashCommandAvailable: false,
      selectedProviderSlashCommands: antigravityCommands,
    });
    expect(whenNotFreshOrCompactable.items.map((item) => item.id)).toEqual([
      "slash:model",
      "slash:side",
      "slash:btw",
      `provider-slash-command:${antigravity}:plan`,
      `provider-slash-command:${antigravity}:clear`,
      `provider-slash-command:${antigravity}:logout`,
    ]);
  });

  it("deduplicates a provider slash command that shares a skill name and supports /skill:<name>", () => {
    const { items: bareSlash } = runHook({
      selectedProviderSkills: sampleSkills,
      selectedProviderSlashCommands: [
        { name: "review", description: "Provider review command" },
        { name: "plan", description: "Create a plan" },
      ],
    });
    expect(bareSlash.map((item) => item.id)).toEqual([
      "slash:model",
      "slash:side",
      "slash:btw",
      "slash:clear",
      `skill:${antigravity}:deploy`,
      `skill:${antigravity}:review`,
      `provider-slash-command:${antigravity}:plan`,
    ]);

    const { items: skillPrefix } = runHook({
      composerTrigger: { kind: "slash-command", query: "skill:rev", rangeStart: 0, rangeEnd: 10 },
      selectedProviderSkills: sampleSkills,
      selectedProviderSlashCommands: antigravityCommands,
    });
    expect(skillPrefix.map((item) => [item.id, item.label])).toEqual([
      [`skill:${antigravity}:review`, "/skill:review"],
    ]);
  });
});
