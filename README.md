# CSVite

A browser-based 3D tactical first-person shooter built with **React, TypeScript, Three.js, and Vite**.

CSVite brings a Counter-Strike-inspired match experience to the browser, with custom 3D rendering, bot opponents, navigable maps, weapon handling, and desktop and touch controls.

> **Status:** In development. Features and gameplay balance may change.

## Features

- **3D first-person gameplay** powered by Three.js and WebGL.
- **Bot opponents** with multiple behavior personalities and difficulty settings.
- **Two maps:** Desert Zone and Factory.
- **Team-based matches:** play as Counter-Terrorists (CT) or Terrorists (T).
- **Configurable matches:** choose a map, team, bot count, difficulty, round count, and round duration.
- **Five weapons:** AK-47, Desert Eagle, M249, AWP, and knife.
- **Gameplay systems:** movement, jumping, crouching, aiming, reloading, recoil, hit detection, and round flow.
- **Bot navigation:** grid-based A* pathfinding with path caching and line-of-sight checks.
- **Responsive controls:** keyboard and mouse on desktop, virtual joystick and touch actions on supported devices.
- **Settings saved locally** in the browser, including graphics quality, resolution scale, field of view, sensitivity, audio, and crosshair options.
- **HUD and match overlays** for health, armor, ammunition, scores, round state, and spectating.

## Tech stack

| Technology | Role |
| --- | --- |
| React 18 | Interface and UI components |
| TypeScript | Application and game logic |
| Three.js 0.170 | 3D scene, camera, models, and rendering |
| Canvas 2D | HUD rendering |
| Vite 5 | Development server and production build |

## Getting started

### Requirements

- Node.js (LTS recommended)
- npm
- A modern browser with WebGL support

### Install

Clone the repository and enter the project directory:

```bash
git clone https://github.com/Abdughafur/CSVite.git
cd CSVite
```

Install dependencies:

```bash
npm install
```

### Run locally

Start the Vite development server:

```bash
npm run dev
```

Open the local URL printed in your terminal.

### Production build

Type-check the project and create a production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Controls

### Desktop

| Action | Control |
| --- | --- |
| Move | W / A / S / D |
| Look around | Mouse |
| Fire | Left mouse button |
| Aim / scope | Right mouse button |
| Jump | Space |
| Reload | R |
| Crouch | C |
| Select weapon | 1–5 |
| Cycle weapon | Q |
| Scoreboard | Hold Tab |
| Pause | Esc |

Click the game view to capture the mouse before playing.

### Touch devices

Use the on-screen virtual joystick to move and drag the look area to change your view. On-screen buttons provide firing, aiming, jumping, crouching, reloading, and weapon switching.

## Project structure

```text
src/
├── components/       # Menus, HUD, settings, overlays, touch controls
├── game/
│   ├── engine.ts     # Main game loop and gameplay orchestration
│   ├── bot.ts        # Bot behavior and combat decisions
│   ├── character.ts  # Character models and animation
│   ├── gunModels.ts # First-person weapon models
│   ├── maps.ts       # Map layouts and environment definitions
│   ├── nav.ts        # Grid navigation and A* pathfinding
│   ├── physics.ts    # Movement, collision, and ray calculations
│   ├── weapons.ts    # Weapon definitions and team data
│   ├── match.ts      # Match configuration and difficulty
│   ├── settings.ts   # Player settings and local persistence
│   └── sfx.ts        # Sound effects
└── App.tsx           # React application entry component
```

## Architecture

CSVite separates the React interface from the gameplay simulation:

- **React UI** manages menus, match setup, settings, HUD overlays, and touch controls.
- **GameEngine** coordinates the game state, rendering, player input, bots, and match flow.
- **Game systems** isolate navigation, physics, maps, weapons, character animation, and sound effects.

This separation is intended to keep gameplay systems maintainable as the project grows.

## Performance notes

CSVite uses WebGL through Three.js. Performance depends on the device, browser, graphics hardware, map, and number of active bots. Lower graphics quality and resolution settings can help on less powerful devices.

## Contributing

Contributions, bug reports, and ideas are welcome.

1. Fork the repository.
2. Create a branch for your change.
3. Make and test your changes with `npm run build`.
4. Open a pull request describing the change.

Please keep changes focused and avoid introducing unnecessary dependencies.

## Project

**CSVite** is developed by [Abdughafur](https://github.com/Abdughafur).

- Repository: [github.com/Abdughafur/CSVite](https://github.com/Abdughafur/CSVite)
