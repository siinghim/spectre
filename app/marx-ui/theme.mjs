// Harness resolves both palettes, including the reader's system preference.
// Removing this plugin pops only our layer, leaving their settings unchanged.
export function installTheme(ctx) {
  const pair = (light, dark) => ({ light, dark })
  const paper = pair('#F8F5ED', '#191918')
  const sheet = pair('#FFFEFA', '#252522')
  const inset = pair('#F1EDE4', '#20201E')
  const sidebar = pair('#EEEAE0', '#141413')
  const ink = pair('#242722', '#F2EEE4')
  const muted = pair('#625E54', '#BFB9AC')
  const caption = pair('#6A6459', '#ABA598')
  const red = pair('#982B2B', '#F5A39B')
  const pressed = pair('#792121', '#FFBCB2')
  const blush = pair('#F3E4DC', '#412B29')
  const onAccent = pair('#FFFEFA', '#261917')
  const gold = pair('#A68B5B', '#CAAC79')
  const bronze = pair('#78592C', '#D7B784')
  const rule = pair('#D8D0BF', '#46443D')
  const hover = pair('rgb(92 66 33 / 7%)', 'rgb(242 226 199 / 9%)')
  const active = pair('rgb(152 43 43 / 9%)', 'rgb(245 163 155 / 14%)')
  const tokens = {
    '--marx-paper': paper, '--marx-sheet': sheet, '--marx-rule': rule,
    '--marx-ink': ink, '--marx-muted': muted, '--marx-red': red,
    // Save the lighter gold for ornament. Bronze has text contrast on paper.
    '--marx-gold': gold, '--marx-bronze': bronze,
    '--dsw-specific-sidebar-fill': sidebar,
    '--dsw-specific-sidebar-nav-item-active': blush,
    '--dsw-specific-sidebar-nav-item-active-accent': blush,
    '--dsw-specific-input-major': sheet,
    '--dsw-specific-login-input': inset,
    '--dsw-specific-selector': inset,
    '--dsw-specific-tip': inset,
    '--dsw-specific-menu': sheet,
    '--dsw-menu-surface-fill': sheet,
    '--dsw-specific-bubble': pair('#EFE7D9', '#35312B'),
    '--dsw-specific-bubble-highlight': pair('#E8D2B8', '#504333'),
  }
  const alias = (names, value) => {
    for (const name of names.split(' ')) tokens['--dsw-alias-' + name] = value
  }
  alias('bg-base', paper)
  alias('bg-layer-1 button-floating-fill menu-group-header-fill', sheet)
  alias('bg-layer-2 button-elevated-fill', pair('#FFFCF6', '#2C2C29'))
  alias('bg-layer-3', pair('#FFFDF8', '#34332F'))
  alias('bg-module-platform bg-multi-select bg-document-preview card-fill', inset)
  alias('bg-overlay card-fill-hover button-floating-hover interactive-bg-hover-solid', pair('#EAE4D8', '#373530'))
  alias('border-l1', pair('rgb(76 57 32 / 10%)', 'rgb(255 238 212 / 9%)'))
  alias('border-l2 border-l2-darkmode-thin', rule)
  alias('border-l3', pair('#CBC3B3', '#514E47'))
  alias('border-l4', pair('#BEB5A5', '#615D54'))
  alias('border-selected appearance-selected-border button-ghost-active-border', bronze)
  alias('label-primary label-primary-bluish label-primary-dimmed menu-icon', ink)
  alias('label-secondary label-document-preview', muted)
  alias('label-tertiary label-caption', caption)
  alias('label-dimmed', pair('#A29C8F', '#777267'))
  alias('label-primary-inverted', paper)
  alias('brand-primary brand-primary-invert brand-text link trajectory-accent', red)
  alias('brand-primary-new-colorprimary-new-color state-business-primary', red)
  alias('interactive-bg-hover turn-trigger-bg-hover', hover)
  alias('interactive-bg-active interactive-bg-hover-accent', active)
  alias('button-ghost-active-fill state-business-tertiary', blush)
  alias('button-ghost-active-hover', pair('#EAD7CE', '#4D3331'))
  // The send arrow uses the info button tokens; other actions use primary.
  alias('button-primary-fill button-info-fill', red)
  alias('button-primary-hover button-info-hover', pressed)
  alias('label-primary-foreground label-on-color', onAccent)
  alias('state-success-primary state-done-primary', pair('#316449', '#98C8A0'))
  alias('state-success-tertiary', pair('#E0EDE0', '#243D32'))
  alias('state-warn-label state-warn-primary', bronze)
  alias('state-warn-tertiary markdown-citation', pair('#F0E5CE', '#40372A'))
  alias('state-error-primary', pair('#AB2229', '#FF9385'))
  alias('state-idle-primary', caption)
  alias('markdown-inline-code markdown-tag markdown-code-block-banner', sidebar)
  alias('markdown-code-block markdown-placeholder turn-trigger-bg', inset)
  alias('tooltip-bg hovercard-bg toast-bg', pair('#302F2A', '#393731'))
  alias('toast-action', pair('#F4CC8C', '#F4CC8C'))
  return ctx.theme.overrideTokens('marx-ui', tokens)
}
