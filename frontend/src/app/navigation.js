import {
  LayoutDashboard, FolderKanban, FlaskConical, ScanSearch, Paintbrush, Bug, Network,
  Smartphone, GitCompare, Accessibility, Gauge, History, FileText, Settings,
} from 'lucide-react'

/**
 * Single source of truth for navigation, routes and placeholder copy.
 * `phase` is the roadmap phase in which the feature becomes functional.
 */
export const navGroups = [
  {
    label: 'Overview',
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard },
      { path: '/projects', label: 'Projects', icon: FolderKanban, phase: 4,
        description: 'Organise websites, saved URLs and browser configurations into projects.',
        empty: 'No projects yet. Project management arrives together with Appwrite persistence.' },
    ],
  },
  {
    label: 'Test',
    items: [
      { path: '/testing', label: 'Browser Testing', icon: FlaskConical, phase: 5,
        description: 'Run real Playwright sessions in Chromium, Firefox and WebKit.',
        empty: 'The test runner is built in Phase 5, after URL validation and SSRF protection.' },
      { path: '/inspector', label: 'Live Inspector', icon: ScanSearch, phase: 6,
        description: 'Inspect the DOM and computed styles of a page in a controlled browser session.',
        empty: 'Needs the browser session manager from Phase 5.' },
      { path: '/css-playground', label: 'CSS Playground', icon: Paintbrush, phase: 6,
        description: 'Inject temporary CSS into a test session and compare before and after.',
        empty: 'Needs the live inspector session from Phase 6.' },
      { path: '/responsive', label: 'Responsive Testing', icon: Smartphone, phase: 8,
        description: 'Check layouts across viewport presets, orientations and device profiles.',
        empty: 'Viewport batch testing is built in Phase 8.' },
    ],
  },
  {
    label: 'Diagnose',
    items: [
      { path: '/javascript', label: 'JavaScript Diagnostics', icon: Bug, phase: 7,
        description: 'Runtime errors, console output and unhandled promise rejections from real runs.',
        empty: 'Diagnostics are collected from real browser sessions starting in Phase 7.' },
      { path: '/network', label: 'Network Inspector', icon: Network, phase: 7,
        description: 'Requests, failures, redirects and CORS-related problems captured in the browser.',
        empty: 'Network capture is built in Phase 7.' },
      { path: '/visual', label: 'Visual Comparison', icon: GitCompare, phase: 8,
        description: 'Pixel-level screenshot comparison across browsers, viewports and runs.',
        empty: 'Screenshot comparison is built in Phase 8.' },
      { path: '/accessibility', label: 'Accessibility', icon: Accessibility, phase: 9,
        description: 'Automated axe-core checks. These do not replace a full WCAG audit.',
        empty: 'Accessibility scanning is built in Phase 9.' },
      { path: '/performance', label: 'Performance', icon: Gauge, phase: 9,
        description: 'Lab measurements such as navigation timing, LCP and CLS.',
        empty: 'Performance collection is built in Phase 9.' },
    ],
  },
  {
    label: 'Records',
    items: [
      { path: '/history', label: 'Test History', icon: History, phase: 4,
        description: 'Reopen earlier test sessions and their results.',
        empty: 'History appears once test sessions are saved.' },
      { path: '/reports', label: 'Reports', icon: FileText, phase: 11,
        description: 'Export findings as PDF or JSON.',
        empty: 'Report generation is built in Phase 11.' },
    ],
  },
  {
    label: 'Account',
    items: [
      { path: '/settings', label: 'Settings', icon: Settings, phase: 3,
        description: 'Profile, preferences and defaults.',
        empty: 'Account settings arrive with authentication in Phase 3.' },
    ],
  },
]

export const navItems = navGroups.flatMap((g) => g.items)
