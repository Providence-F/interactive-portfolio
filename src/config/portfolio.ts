export interface AboutSegment {
  text: string;
  highlight?: boolean;
  href?: string;
}

export interface StackRow {
  category: string;
  items: string[];
}

export interface SocialItem {
  id: 'email' | 'x' | 'discord' | 'kyodo';
  label: string;
  displayUrl: string;
  handle: string;
  copyText: string;
  href?: string;
  bio: string;
  useDemoAssets?: boolean;
  emailPreview?: {
    to: string;
    from: string;
    subject: string;
    body: string;
  };
  discordPreview?: {
    pronouns: string;
    status: string;
  };
  kyodoPreview?: {
    memberSince: string;
  };
}

export interface WeatherConfig {
  city: string;
  airportCode: string;
  utcOffsetLabel: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  fallbackTempC: number;
  fallbackFeelsLikeC: number;
  sunriseMinutes: number;
  sunsetMinutes: number;
}

export interface MusicConfig {
  title: string;
  artist: string;
  marqueeText: string;
  durationSec: number;
  initialElapsedSec: number;
  videoUrl?: string;
  audioUrl?: string;
}

export type ProjectCardType =
  | { id: string; type: 'component'; variant: string; width: number; height?: number }
  | {
      id: string;
      type: 'image';
      src: string;
      alt: string;
      width: number;
      height: number;
      contain?: { scale: number; radius?: number };
      offset?: { x?: number; y?: number };
      with?: string;
    }
  | {
      id: string;
      type: 'video';
      src: string;
      poster?: string;
      alt?: string;
      width: number;
      height: number;
      contain?: { scale: number; radius?: number };
      offset?: { x?: number; y?: number };
      with?: string;
    };

export interface ProjectGroup {
  id: string;
  title: string;
  description: string;
  mention?: { name: string; href: string };
  count: number;
  cards: ProjectCardType[];
}

export interface PortfolioConfig {
  mode: 'demo' | 'blank';
  showStickers?: boolean;
  mascotStyle?: 'teki' | 'minimal';
  profile: {
    name: string;
    heroLine1: string;
    heroPrefix: string;
    keywords: { visuals: string; code: string; motion: string };
    aboutParagraphs: AboutSegment[][];
    stack: StackRow[];
  };
  socials: SocialItem[];
  weather: WeatherConfig;
  music: MusicConfig;
  projects: ProjectGroup[];
}

interface RawWorkItem {
  slug: string;
  client: string;
  title: string;
  category: string;
  year: string;
  width: number;
  height: number;
  image?: string;
  contain?: { scale: number; radius?: number };
  offset?: { x?: number; y?: number };
  with?: string;
}

// 1:1 Verbatim `16396 / 70187` work catalog from teki.gg (all 73 real items & exact dimensions!)
const VERBATIM_WORK_ITEMS: RawWorkItem[] = [
  { slug: 'circle-v3', client: 'Cyfrin', title: 'Circle Updraft Course', category: 'Trailer', year: '2025', width: 1280, height: 720 },
  { slug: 'badge-demo-11', client: 'Cyfrin', title: 'Cyfrin Updraft', category: 'Badge System', year: '2025', width: 1280, height: 720 },
  { slug: 'full-01', client: 'Cyfrin', title: 'BattleChain Brand', category: 'Brand Motion', year: '2026', width: 1080, height: 720, with: 'shaheenmp4' },
  { slug: 'cygent-intro', client: 'Cyfrin', title: 'Cygent Intro', category: 'Logo Reveal', year: '2026', width: 1280, height: 720 },
  { slug: 'cyfrin-security-researcher-portrait-01', client: 'Cyfrin', title: 'Cyfrin security basics', category: 'Social Campaign', year: '2024', width: 406, height: 720 },
  { slug: 'rpv9', client: 'Cyfrin', title: 'RocketPool Updraft Course', category: 'Product Motion', year: '2025', width: 1280, height: 720, with: 'shaheenmp4' },
  { slug: 'cyfrin-security-researcher', client: 'Cyfrin', title: 'Cyfrin Profiles', category: 'Reveal Trailer', year: '2025', width: 1280, height: 720 },
  { slug: 'draft-04', client: 'Cyfrin', title: 'Updraft Platform', category: 'Campaign', year: '2026', width: 1280, height: 720, with: 'shaheenmp4' },
  { slug: 'cyfrin-security-researcher-portrait-02', client: 'Cyfrin', title: 'Cyfrin security basics', category: 'Social Campaign', year: '2024', width: 406, height: 720 },
  { slug: 'j-test-18', client: 'Cyfrin', title: 'Cyfrin Jobs', category: 'Product Trailer', year: '2025', width: 1280, height: 720 },
  { slug: 'rpv9-cut-03', client: 'Cyfrin', title: 'RocketPool Updraft Course', category: 'Product Motion', year: '2025', width: 1280, height: 720, with: 'shaheenmp4' },

  { slug: 'cyfrin-v3-motion-1', client: 'Cyfrin Site V3', title: 'Cyfrin V3 Interaction', category: 'UI Motion', year: '2026', width: 830, height: 720 },
  { slug: 'cyfrin-v3-hero', client: 'Cyfrin Site V3', title: 'Cyfrin V3 Hero', category: 'Web Design', year: '2026', width: 1266, height: 720, image: '/work/images/cyfrin-v3/hero.webp' },
  { slug: 'cyfrin-v3-motion-2', client: 'Cyfrin Site V3', title: 'Cyfrin V3 Showcase', category: 'Web Motion', year: '2026', width: 1226, height: 720 },
  { slug: 'cyfrin-v3-operate', client: 'Cyfrin Site V3', title: 'Built for How You Operate', category: 'Web Design', year: '2026', width: 1332, height: 720, image: '/work/images/cyfrin-v3/operate.webp' },

  { slug: 'kyodo-icon-purple', client: 'Kyodo', title: 'Kyodo App Icon', category: 'Brand Icon', year: '2026', width: 1239, height: 720, image: '/work/images/kyodo-icon-purple.webp' },
  { slug: 'icon-video', client: 'Kyodo', title: 'Kyodo Icon', category: 'Brand Motion', year: '2026', width: 540, height: 540, contain: { scale: 0.74, radius: 0.225 }, with: 'shaheenmp4' },
  { slug: 'kyodo-labs-banner', client: 'Kyodo', title: 'Kyodo Labs', category: 'Brand Motion', year: '2026', width: 804, height: 440 },
  { slug: 'kyodo-circles-reorder-dark', client: 'Kyodo', title: 'Circles Reorder', category: 'UI Motion', year: '2026', width: 1280, height: 720 },
  { slug: 'kyodo-mentions-dark', client: 'Kyodo', title: 'Mentions Intro', category: 'UI Motion', year: '2026', width: 1280, height: 720 },
  { slug: 'kyodo-cat-loader-light', client: 'Kyodo', title: 'Kyodo Cat Loader', category: 'Loading Motion', year: '2026', width: 1280, height: 720 },
  { slug: 'kyodo-website', client: 'Kyodo', title: 'Kyodo Website', category: 'Web Design', year: '2026', width: 1368, height: 720, offset: { y: 0.06 } },
  { slug: 'kyodo-bento', client: 'Kyodo', title: 'Kyodo Features', category: 'Web Design', year: '2026', width: 832, height: 720, image: '/work/images/kyodo-bento.webp' },
  { slug: 'kyodo-onboarding', client: 'Kyodo', title: 'Kyodo Onboarding', category: 'Product Design', year: '2026', width: 937, height: 720, image: '/work/images/kyodo-onboarding.webp' },
  { slug: 'chats', client: 'Kyodo', title: 'Chat Reactions', category: 'UI Motion', year: '2026', width: 1280, height: 690 },
  { slug: 'cards-twt', client: 'Kyodo', title: 'Social Cards', category: 'Product Motion', year: '2026', width: 1260, height: 720 },

  { slug: 'battlechain-bridge', client: 'BattleChain', title: 'BattleChain Bridge', category: 'Branding', year: '2026', width: 1436, height: 720, image: '/work/images/battlechain/bridge.webp' },
  { slug: 'battlechain-site', client: 'BattleChain', title: 'BattleChain Site', category: 'Web Motion', year: '2026', width: 1418, height: 720 },
  { slug: 'battlechain-problem', client: 'BattleChain', title: 'The Problem', category: 'Web Design', year: '2026', width: 1542, height: 720, image: '/work/images/battlechain/problem.webp' },
  { slug: 'battlechain-hero', client: 'BattleChain', title: 'Battle-Tested Deployments', category: 'Web Design', year: '2026', width: 1118, height: 720, image: '/work/images/battlechain/hero.webp' },
  { slug: 'battlechain-emblem-grid', client: 'BattleChain', title: 'Emblem Construction', category: 'Branding', year: '2026', width: 653, height: 720, image: '/work/images/battlechain/emblem-grid.webp' },
  { slug: 'battlechain-social', client: 'BattleChain', title: 'BattleChain Social', category: 'Branding', year: '2026', width: 720, height: 720, image: '/work/images/battlechain/social.webp' },
  { slug: 'battlechain-merch', client: 'BattleChain', title: 'Go Attackable Merch', category: 'Branding', year: '2026', width: 1007, height: 720, image: '/work/images/battlechain/merch.webp' },

  { slug: 'updraft-leaderboard-badges', client: 'Cyfrin Updraft', title: 'Leaderboard Badges', category: 'Badge System', year: '2025', width: 1235, height: 720, image: '/work/images/updraft/leaderboard-badges.webp' },
  { slug: 'updraft-pricing', client: 'Cyfrin Updraft', title: 'Solidity+ Pricing', category: 'Product Design', year: '2025', width: 903, height: 720, image: '/work/images/updraft/pricing.webp' },
  { slug: 'updraft-dashboard', client: 'Cyfrin Updraft', title: 'Updraft Dashboard', category: 'Product Design', year: '2025', width: 1021, height: 720, image: '/work/images/updraft/dashboard.webp' },
  { slug: 'updraft-courses', client: 'Cyfrin Updraft', title: 'Updraft Courses', category: 'Web Design', year: '2025', width: 1135, height: 720, image: '/work/images/updraft/courses.webp' },
  { slug: 'updraft-avatars', client: 'Cyfrin Updraft', title: 'Profile Avatars', category: 'Illustration', year: '2025', width: 1357, height: 720, image: '/work/images/updraft/avatars.webp' },
  { slug: 'updraft-achievement-card', client: 'Cyfrin Updraft', title: 'Uniswap V3 Achievement', category: 'Product Design', year: '2025', width: 720, height: 720, image: '/work/images/updraft/achievement-card.webp' },
  { slug: 'updraft-badges-grid', client: 'Cyfrin Updraft', title: 'Achievement Badges', category: 'Badge System', year: '2025', width: 720, height: 720, image: '/work/images/updraft/badges-grid.webp' },

  { slug: 'solodit-landing', client: 'Cyfrin Solodit', title: 'Solodit Landing', category: 'Web Design', year: '2025', width: 1103, height: 720, image: '/work/images/solodit/landing.webp' },
  { slug: 'solodit-features', client: 'Cyfrin Solodit', title: 'Solodit Features', category: 'Web Design', year: '2025', width: 1103, height: 720, image: '/work/images/solodit/features.webp' },
  { slug: 'solodit-finding', client: 'Cyfrin Solodit', title: 'Solodit Finding Report', category: 'Product Design', year: '2025', width: 1082, height: 720, image: '/work/images/solodit/finding.webp' },
  { slug: 'solodit-notes-prompt', client: 'Cyfrin Solodit', title: 'Solodit Notes Prompt', category: 'Product Design', year: '2025', width: 869, height: 720, image: '/work/images/solodit/notes-prompt.webp' },
  { slug: 'solodit-contribution-modal', client: 'Cyfrin Solodit', title: 'Solodit Contribution Modal', category: 'Product Design', year: '2025', width: 874, height: 720, image: '/work/images/solodit/contribution-modal.webp' },

  { slug: 'cyfrin-v2-hero', client: 'Cyfrin Site V2', title: 'Cyfrin V2 Hero', category: 'Web Design', year: '2025', width: 999, height: 720, image: '/work/images/cyfrin-v2/hero.webp' },
  { slug: 'cyfrin-v2-problem-globe', client: 'Cyfrin Site V2', title: 'Security Problem Globe', category: 'Web Design', year: '2025', width: 999, height: 720, image: '/work/images/cyfrin-v2/problem-globe.webp' },
  { slug: 'cyfrin-v2-intelligence', client: 'Cyfrin Site V2', title: 'Chain Intelligence', category: 'Web Design', year: '2025', width: 936, height: 720, image: '/work/images/cyfrin-v2/intelligence.webp' },
  { slug: 'cyfrin-v2-minecart', client: 'Cyfrin Site V2', title: 'Isometric Minecart', category: 'Illustration', year: '2025', width: 720, height: 720, image: '/work/images/cyfrin-v2/minecart.webp' },
  { slug: 'cyfrin-v2-basket', client: 'Cyfrin Site V2', title: 'Isometric Basket', category: 'Illustration', year: '2025', width: 720, height: 720, image: '/work/images/cyfrin-v2/basket.webp' },
  { slug: 'cyfrin-v2-institution', client: 'Cyfrin Site V2', title: 'Isometric Institution', category: 'Illustration', year: '2025', width: 720, height: 720, image: '/work/images/cyfrin-v2/institution.webp' },
  { slug: 'cyfrin-v2-treasury', client: 'Cyfrin Site V2', title: 'Isometric Treasury', category: 'Illustration', year: '2025', width: 720, height: 720, image: '/work/images/cyfrin-v2/treasury.webp' },

  { slug: 'cygent-headline', client: 'Cygent', title: 'AI-Powered Auditing', category: 'Branding', year: '2026', width: 1280, height: 720, image: '/work/images/cygent/headline.webp' },
  { slug: 'cygent-motion-2', client: 'Cygent', title: 'Cygent UI Motion', category: 'UI Motion', year: '2026', width: 808, height: 720 },
  { slug: 'cygent-motion-1', client: 'Cygent', title: 'Cygent Site Motion', category: 'Web Motion', year: '2026', width: 1372, height: 720 },
  { slug: 'cygent-how-it-works', client: 'Cygent', title: 'How Cygent Works', category: 'Web Design', year: '2026', width: 1478, height: 720, image: '/work/images/cygent/how-it-works.webp' },
  { slug: 'cygent-logotype', client: 'Cygent', title: 'Cygent Logotype', category: 'Branding', year: '2026', width: 722, height: 720, image: '/work/images/cygent/logotype.webp' },
  { slug: 'cygent-emblem-grid', client: 'Cygent', title: 'Cygent Emblem Grid', category: 'Branding', year: '2026', width: 582, height: 720, image: '/work/images/cygent/emblem-grid.webp' },

  { slug: 'app-icon-dock', client: 'App Icons', title: 'Dock', category: 'App Icons', year: '2024', width: 1117, height: 720, image: '/work/images/app-icons/Dock.webp' },
  { slug: 'app-icon-figma', client: 'App Icons', title: 'Figma', category: 'App Icons', year: '2024', width: 821, height: 720, image: '/work/images/app-icons/Figma.webp' },
  { slug: 'app-icon-github', client: 'App Icons', title: 'GitHub', category: 'App Icons', year: '2024', width: 780, height: 720, image: '/work/images/app-icons/GitHub.webp' },
  { slug: 'app-icon-family', client: 'App Icons', title: 'Family', category: 'App Icons', year: '2024', width: 821, height: 720, image: '/work/images/app-icons/Family.webp' },
  { slug: 'app-icon-telegram', client: 'App Icons', title: 'Telegram', category: 'App Icons', year: '2024', width: 780, height: 720, image: '/work/images/app-icons/Telegram.webp' },
  { slug: 'app-icon-arc', client: 'App Icons', title: 'Arc Browser', category: 'App Icons', year: '2024', width: 795, height: 720, image: '/work/images/app-icons/Arc.webp' },
  { slug: 'app-icon-discord', client: 'App Icons', title: 'Discord', category: 'App Icons', year: '2024', width: 830, height: 720, image: '/work/images/app-icons/Discord.webp' },
  { slug: 'app-icon-amie', client: 'App Icons', title: 'Amie', category: 'App Icons', year: '2024', width: 821, height: 720, image: '/work/images/app-icons/Amie.webp' },
  { slug: 'app-icon-twitter', client: 'App Icons', title: 'Twitter', category: 'App Icons', year: '2024', width: 780, height: 720, image: '/work/images/app-icons/Twitter.webp' },
  { slug: 'app-icon-spotify', client: 'App Icons', title: 'Spotify', category: 'App Icons', year: '2024', width: 756, height: 720, image: '/work/images/app-icons/Spotify.webp' },
  { slug: 'app-icon-slack', client: 'App Icons', title: 'Slack', category: 'App Icons', year: '2024', width: 780, height: 720, image: '/work/images/app-icons/Slack.webp' },

  { slug: 'jinxxy-branding', client: 'Jinxxy', title: 'Jinxxy Branding', category: 'Branding', year: '2024', width: 1150, height: 720 },
  { slug: 'jinxxy-interaction', client: 'Jinxxy', title: 'Jinxxy Interaction', category: 'Interaction', year: '2024', width: 1150, height: 720 },
  { slug: 'jinxxy-toggles', client: 'Jinxxy', title: 'Jinxxy Toggles', category: 'Interaction Preview', year: '2024', width: 1149, height: 720, image: '/work/images/jinxxy-toggles.webp' },
  { slug: 'jinxxy-logotype', client: 'Jinxxy', title: 'Jinxxy Logotype', category: 'Logotype', year: '2024', width: 1281, height: 720, image: '/work/images/jinxxy-logotype.webp' },
];

const VERBATIM_WORK_GROUPS: {
  client: string;
  title: string;
  blurb: string;
  mention?: { name: string; href: string };
}[] = [
  { client: 'Cyfrin Site V3', title: 'Cyfrin Site V3', blurb: 'Institutional web redesign, diagrams and interactive motion for Cyfrin.' },
  { client: 'Kyodo', title: 'Kyodo', blurb: 'Icon, chat and product motion for Kyodo.' },
  { client: 'Cyfrin', title: 'Product trailers', blurb: 'Trailers, course reveals and brand motion for Cyfrin and its products.' },
  { client: 'BattleChain', title: 'BattleChain', blurb: 'Brand identity, website, emblem system and motion for BattleChain.' },
  { client: 'Cyfrin Updraft', title: 'Cyfrin Updraft', blurb: 'Product design, badge system, avatars and UI for Cyfrin Updraft.' },
  { client: 'Cyfrin Solodit', title: 'Cyfrin Solodit', blurb: 'Product design, landing page and illustrations for Cyfrin Solodit.' },
  { client: 'Cyfrin Site V2', title: 'Cyfrin Site V2', blurb: 'Website redesign and isometric illustration system for Cyfrin.' },
  { client: 'Cygent', title: 'Cygent', blurb: 'Brand identity, emblem system, product UI and motion for Cygent.' },
  {
    client: 'App Icons',
    title: 'App Icons',
    blurb: 'A collection of app icons I designed with @anahoward.',
    mention: { name: '@anahoward', href: 'https://x.com/anahoward' },
  },
  { client: 'Jinxxy', title: 'Jinxxy', blurb: 'Branding and interaction motion for Jinxxy.' },
];

function buildVerbatimDemoProjects(): ProjectGroup[] {
  return VERBATIM_WORK_GROUPS.map((g) => {
    const items = VERBATIM_WORK_ITEMS.filter((it) => it.client === g.client);
    const cards: ProjectCardType[] = items.map((it) => {
      if (it.image) {
        return {
          id: it.slug,
          type: 'image',
          src: it.image,
          alt: `${it.title}, ${it.category.toLowerCase()}, ${it.year}`,
          width: it.width,
          height: it.height,
          contain: it.contain,
          offset: it.offset,
          with: it.with,
        };
      }
      return {
        id: it.slug,
        type: 'video',
        src: `https://www.teki.gg/work/videos/${it.slug}.mp4`,
        poster: `/work/posters/${it.slug}.webp`,
        alt: `${it.title}, ${it.category.toLowerCase()}, ${it.year}`,
        width: it.width,
        height: it.height,
        contain: it.contain,
        offset: it.offset,
        with: it.with,
      };
    });
    return {
      id: g.client,
      title: g.title,
      description: g.blurb,
      mention: g.mention,
      count: cards.length,
      cards,
    };
  });
}

export const demoPortfolioConfig: PortfolioConfig = {
  mode: 'demo',
  showStickers: true,
  mascotStyle: 'teki',
  profile: {
    name: 'Teki',
    heroLine1: 'I’m Teki. I design & engineer products.',
    heroPrefix: 'I work in',
    keywords: { visuals: 'visuals', code: 'code', motion: 'motion' },
    aboutParagraphs: [
      [
        {
          text: 'I’m a 21-year-old product designer & design engineer in Erbil, currently head of design at ',
        },
        { text: 'Cyfrin', highlight: true, href: 'https://cyfrin.io' },
        {
          text: ', where I’m building products for blockchain enterprises and security researchers. My work spans interfaces, visual identity, motion, illustrations, and code.',
        },
      ],
      [
        { text: 'I also founded ' },
        { text: 'Kyodo', highlight: true, href: 'https://kyodo.app' },
        {
          text: '. A social platform for fandoms and communities with over 350K+ users and a growing community.',
        },
      ],
      [
        {
          text: 'Previously, I was working at Whitespace. A local design agency where I’ve worked on design and production implementations.',
        },
      ],
    ],
    stack: [
      {
        category: 'Design',
        items: ['Design systems', 'Micro-interactions', 'Branding', 'Figma', 'Illustrator'],
      },
      {
        category: 'Code',
        items: ['Full-Stack', 'WebGL/GPU', 'Swift', 'React/RN', 'Procedural Visuals'],
      },
      {
        category: 'Motion',
        items: ['UI & Interactions', 'Product Trailers', 'After Effects', 'Cavalry', 'Rive'],
      },
    ],
  },
  socials: [
    {
      id: 'x',
      label: 'X',
      displayUrl: 'x.com/tekigg',
      handle: '@tekigg',
      copyText: 'https://x.com/tekigg',
      href: 'https://x.com/tekigg',
      bio: '21 · loves rectangles',
      useDemoAssets: true,
    },
    {
      id: 'discord',
      label: 'Discord',
      displayUrl: 'discord.com/tekigg',
      handle: 'tekigg',
      copyText: 'tekigg',
      bio: 'Design & shaders',
      useDemoAssets: true,
      discordPreview: {
        pronouns: 'He / They',
        status: '<- biggest P3 color spa...',
      },
    },
    {
      id: 'kyodo',
      label: 'Kyodo',
      displayUrl: 'kyodo.app/tekigg',
      handle: 'Teki',
      copyText: 'https://kyodo.app/s/u/teki',
      href: 'https://kyodo.app/s/u/teki',
      bio: 'Designer @ Kyodo! 🎨',
      useDemoAssets: true,
      kyodoPreview: {
        memberSince: 'Member since Mar 24th, 2026',
      },
    },
    {
      id: 'email',
      label: 'Email',
      displayUrl: 'sup@teki.gg',
      handle: 'sup@teki.gg',
      copyText: 'sup@teki.gg',
      href: 'mailto:sup@teki.gg',
      bio: 'Say hi or pitch something weird',
      useDemoAssets: true,
      emailPreview: {
        to: 'sup@teki.gg',
        from: 'design@f500.com',
        subject: 'Hey Teki! 👀',
        body: 'Wanna grab coffee? 😉',
      },
    },
  ],
  weather: {
    city: 'Erbil',
    airportCode: 'EBL',
    utcOffsetLabel: '-5',
    latitude: 36.1911,
    longitude: 44.0092,
    timeZone: 'Asia/Baghdad',
    fallbackTempC: 12,
    fallbackFeelsLikeC: 10,
    sunriseMinutes: 433,
    sunsetMinutes: 1015,
  },
  music: {
    title: 'WannaCry',
    artist: 'Ninajirachi, Porter Robinson',
    marqueeText: 'WANNACRY — NINAJIRACHI · ',
    durationSec: 219,
    initialElapsedSec: 148,
  },
  projects: buildVerbatimDemoProjects(),
};

export const blankPortfolioConfig: PortfolioConfig = {
  mode: 'blank',
  showStickers: false,
  mascotStyle: 'minimal',
  profile: {
    name: 'Name',
    heroLine1: 'I’m [Name]. I design & engineer products.',
    heroPrefix: 'I work in',
    keywords: { visuals: 'visuals', code: 'code', motion: 'motion' },
    aboutParagraphs: [
      [
        { text: 'Write a concise bio introducing your craft, city, and current role at ' },
        { text: 'Studio A', highlight: true, href: '#' },
        { text: '. Focus on systems, interfaces, motion, and engineering depth.' },
      ],
      [
        { text: 'Highlight a flagship project or venture such as ' },
        { text: 'Project B', highlight: true, href: '#' },
        { text: ' with concrete scale or impact metrics.' },
      ],
      [
        { text: 'Add one short sentence covering previous studios, agencies, or collaborations.' },
      ],
    ],
    stack: [
      { category: 'Design', items: ['Design systems', 'Micro-interactions', 'Branding', 'Figma'] },
      { category: 'Code', items: ['TypeScript', 'React', 'WebGL/GPU', 'Procedural Visuals'] },
      { category: 'Motion', items: ['UI & Interactions', 'Product Trailers', 'After Effects', 'Rive'] },
    ],
  },
  socials: [
    {
      id: 'email',
      label: 'Email',
      displayUrl: 'hello@domain.com',
      handle: 'hello@domain.com',
      copyText: 'hello@domain.com',
      bio: 'Direct inbox',
      emailPreview: {
        to: 'hello@domain.com',
        from: 'client@company.com',
        subject: 'Hey! 👋',
        body: 'Would love to collaborate on a new product.',
      },
    },
    {
      id: 'x',
      label: 'X',
      displayUrl: 'x.com/handle',
      handle: '@handle',
      copyText: 'https://x.com/handle',
      bio: 'Product designer & engineer',
    },
    {
      id: 'discord',
      label: 'Discord',
      displayUrl: 'discord.com/handle',
      handle: 'handle',
      copyText: 'handle',
      bio: 'Community handle',
      discordPreview: { pronouns: 'They / Them', status: 'Building something new...' },
    },
    {
      id: 'kyodo',
      label: 'Hub',
      displayUrl: 'domain.com',
      handle: 'Name',
      copyText: 'https://domain.com',
      bio: 'Community profile',
      kyodoPreview: { memberSince: 'Custom Slot #4' },
    },
  ],
  weather: {
    city: 'Shanghai',
    airportCode: 'SHA',
    utcOffsetLabel: '+8',
    latitude: 31.2304,
    longitude: 121.4737,
    timeZone: 'Asia/Shanghai',
    fallbackTempC: 18,
    fallbackFeelsLikeC: 17,
    sunriseMinutes: 390,
    sunsetMinutes: 1080,
  },
  music: {
    title: 'Your Track Title',
    artist: 'Artist Name',
    marqueeText: 'NOW PLAYING — YOUR TRACK · ',
    durationSec: 210,
    initialElapsedSec: 92,
  },
  projects: [
    {
      id: 'project-a',
      title: 'Project A',
      description: 'Replace with a 1-line summary of scope, role, and craft deliverables.',
      count: 4,
      cards: [
        { id: 'ba-1', type: 'component', variant: 'blank-web', width: 390, height: 250 },
        { id: 'ba-2', type: 'component', variant: 'blank-interactive', width: 360, height: 250 },
        { id: 'ba-3', type: 'component', variant: 'blank-motion', width: 340, height: 250 },
        { id: 'ba-4', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
      ],
    },
    {
      id: 'project-b',
      title: 'Project B',
      description: 'Drop image/video URLs or interactive React/Canvas demos into portfolio.ts.',
      count: 4,
      cards: [
        { id: 'bb-1', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
        { id: 'bb-2', type: 'component', variant: 'blank-web', width: 390, height: 250 },
        { id: 'bb-3', type: 'component', variant: 'blank-motion', width: 350, height: 250 },
        { id: 'bb-4', type: 'component', variant: 'blank-interactive', width: 360, height: 250 },
      ],
    },
    {
      id: 'project-c',
      title: 'Project C',
      description: 'Design system, component architecture, and micro-interaction study.',
      count: 4,
      cards: [
        { id: 'bc-1', type: 'component', variant: 'blank-motion', width: 360, height: 250 },
        { id: 'bc-2', type: 'component', variant: 'blank-interactive', width: 340, height: 250 },
        { id: 'bc-3', type: 'component', variant: 'blank-web', width: 390, height: 250 },
        { id: 'bc-4', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
      ],
    },
    {
      id: 'project-d',
      title: 'Project D',
      description: 'Brand identity, visual direction, and procedural graphics exploration.',
      count: 4,
      cards: [
        { id: 'bd-1', type: 'component', variant: 'blank-interactive', width: 370, height: 250 },
        { id: 'bd-2', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
        { id: 'bd-3', type: 'component', variant: 'blank-web', width: 390, height: 250 },
        { id: 'bd-4', type: 'component', variant: 'blank-motion', width: 340, height: 250 },
      ],
    },
    {
      id: 'project-e',
      title: 'Project E',
      description: 'Full-stack product engineering, WebGL prototypes, and shader visuals.',
      count: 4,
      cards: [
        { id: 'be-1', type: 'component', variant: 'blank-web', width: 390, height: 250 },
        { id: 'be-2', type: 'component', variant: 'blank-motion', width: 350, height: 250 },
        { id: 'be-3', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
        { id: 'be-4', type: 'component', variant: 'blank-interactive', width: 360, height: 250 },
      ],
    },
    {
      id: 'project-f',
      title: 'Project F',
      description: 'Iconography, motion trailers, and polished shipping experiments.',
      count: 4,
      cards: [
        { id: 'bf-1', type: 'component', variant: 'blank-icon', width: 250, height: 250 },
        { id: 'bf-2', type: 'component', variant: 'blank-interactive', width: 360, height: 250 },
        { id: 'bf-3', type: 'component', variant: 'blank-motion', width: 350, height: 250 },
        { id: 'bf-4', type: 'component', variant: 'blank-web', width: 390, height: 250 },
      ],
    },
  ],
};
