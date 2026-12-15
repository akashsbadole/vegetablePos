# Skills Reference for Veg POS

This document lists the available skills configured for this project and when to use them.

## Available Skills

### 1. frontend-design
**Location**: `.kilo/skills/frontend-design/SKILL.md`

**When to use**: Building or refactoring UI components, pages, or applications. Creates distinctive, production-grade frontend interfaces with high design quality.

**Triggers**: 
- "build a component"
- "design a page"
- "create UI"
- "style this"
- "make it look good"

### 2. vercel-react-best-practices
**Location**: `.kilo/skills/vercel-react-best-practices/SKILL.md`

**When to use**: Writing, reviewing, or refactoring React/Next.js code for optimal performance patterns.

**Triggers**:
- React component optimization
- Next.js performance improvements
- Data fetching patterns
- Bundle optimization
- Server/Client component decisions

### 3. vercel-composition-patterns
**Location**: `.kilo/skills/vercel-composition-patterns/SKILL.md`

**When to use**: Refactoring components with boolean prop proliferation, building flexible component libraries, or designing reusable APIs.

**Triggers**:
- Compound components
- Render props
- Context providers
- Component architecture
- Boolean prop explosion

### 4. web-design-guidelines
**Location**: `.kilo/skills/web-design-guidelines/SKILL.md`

**When to use**: Reviewing UI code for accessibility, UX, and design best practices compliance.

**Triggers**:
- "review my UI"
- "check accessibility"
- "audit design"
- "review UX"
- "check against best practices"

### 5. webapp-testing
**Location**: `.kilo/skills/webapp-testing/SKILL.md`

**When to use**: Testing local web applications using Playwright for verifying functionality, debugging UI, capturing screenshots, and viewing browser logs.

**Triggers**:
- "test this page"
- "run e2e tests"
- "check for console errors"
- "screenshot this"
- "verify functionality"

### 6. agent-md-refactor
**Location**: `.kilo/skills/agent-md-refactor/SKILL.md`

**When to use**: Refactoring bloated AGENTS.md, CLAUDE.md, or similar agent instruction files to follow progressive disclosure principles.

**Triggers**:
- "refactor AGENTS.md"
- "split documentation"
- "organize agent instructions"

### 7. kilo-config
**Location**: Built-in

**When to use**: Kilo configuration questions - config paths, kilo.json fields, commands, agents, skills, permissions, MCPs, providers, TUI settings, and Agent Manager worktree setup.

**Triggers**:
- "kilo config"
- "agent manager"
- "worktree setup"
- "configuration"

### 8. ponytail
**Location**: `.kilo/skills/ponytail/SKILL.md`

**When to use**: Finding the laziest/simplest solution that works - YAGNI, standard library over custom code, native features over dependencies.

**Triggers**:
- "ponytail"
- "be lazy"
- "lazy mode"
- "simplest solution"
- "minimal solution"
- "yagni"
- "do less"
- "shortest path"

## How to Load a Skill

Use the `skill` tool with the skill name:

```bash
# Example: Load frontend-design skill
skill("frontend-design")
```

## Skill Selection Guide

| Task Type | Recommended Skills |
|-----------|-------------------|
| New POS feature UI | `frontend-design`, `vercel-react-best-practices` |
| Dashboard chart | `frontend-design`, `vercel-composition-patterns` |
| Refactor component | `vercel-composition-patterns`, `vercel-react-best-practices` |
| Accessibility audit | `web-design-guidelines` |
| E2E testing | `webapp-testing` |
| Simplify code | `ponytail` |
| Agent docs | `agent-md-refactor` |
| Config help | `kilo-config` |

## Adding Custom Skills

To add a project-specific skill:

1. Create a directory under `.kilo/skills/` or `.kilo/agent/`
2. Add a `SKILL.md` file with instructions
3. Reference it in this file

Example structure:
```
.kilo/skills/
├── veg-pos-pos-patterns/
│   └── SKILL.md
└── veg-pos-testing/
    └── SKILL.md
```

## Project-Specific Skills (Not Yet Created)

### veg-pos-pos-patterns (Recommended)
Would cover:
- POS component patterns (ItemGrid, CartPanel, BillPrint)
- Dexie + useLiveQuery patterns
- Touch-first interaction patterns
- Voice recognition integration
- Offline-first architecture

### veg-pos-testing (Recommended)
Would cover:
- Vitest patterns for Dexie mocking
- Playwright E2E helpers
- Testing voice recognition
- Testing IndexedDB operations

### veg-pos-catalog (Recommended)
Would cover:
- Catalog seeding patterns
- Pack variant generation
- CSV import/export workflows
- Voice alias management

## Skill Loading Examples

```bash
# Load multiple skills for a complex task
skill("frontend-design")
skill("vercel-react-best-practices")

# Load testing skill for E2E work
skill("webapp-testing")

# Load composition patterns for refactoring
skill("vercel-composition-patterns")

# Load lazy mode for quick fixes
skill("ponytail")
```