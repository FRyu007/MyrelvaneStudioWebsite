---
title: Myrelvane Game Settings Kit v1.0.1 is now available
description: Version 1.0.1 of the Myrelvane Game Settings Kit is available on itch.io, covering display, audio, graphics, input rebinding and persistent configuration.
publishDate: 2026-10-04
tags:
  - Release
  - Godot
  - Developer Tools
productId: game-settings-kit
---

The Myrelvane Game Settings Kit is a production-oriented settings toolkit for
Godot games, and version 1.0.1 is now available on itch.io.

We built the kit because every game needs a settings screen, and writing the
same one again for each project is exactly the repetition a toolkit should
remove. It ships as a drop-in addon for Godot 4: it installs no autoload, and it
does not modify your project unless you ask it to.

## What it covers

- **Display settings** — fullscreen toggle, resolution selection and VSync
  handling, with explicit control over the viewport a game actually renders at.
- **Audio controls** — separate music and SFX volume levels, routed across
  whichever audio buses your project defines.
- **Graphics presets** — named quality presets so players can pick a tier
  instead of being shown a list of individual switches.
- **Input rebinding** — keyboard, mouse, joypad buttons and axes, so a player can
  move a control without you shipping a settings screen per input device.
- **Persistent configuration** — versioned `ConfigFile` storage that migrates an
  older configuration forward rather than discarding a player's settings.
- **Reusable settings UI** — a ready-to-use settings panel, plus the runtime
  services behind it, so you can also drive the same settings from your own
  interface if you would rather build one.

## Refined visual design in 1.0.1

Version 1.0.1 refines the kit's Myrelvane visual design. The panel now shares
the studio's dark navy surface palette, typography scale and restrained cyan
accent treatment, so a settings screen built with the kit sits alongside the rest
of a game's interface instead of looking bolted on. Controls were also tightened
for contrast and hit area, so they remain legible and comfortably tappable on
both desktop and handheld displays.

## Getting it

The kit is available on itch.io. It is a Godot 4 addon, so it drops into a
project's `addons` folder, and it documents its own integration steps and
renderer requirements.