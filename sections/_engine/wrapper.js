// Generates the Liquid that every section shares: the scoped {% style %} block
// that turns shared settings into CSS variables, and the <wb-section> wrapper.
// Only settings that exist in a given output (full section vs lite app block)
// are referenced, so the same section source compiles to both.

function v(name, expr, unit = '') {
  return `--wb-${name}: {{ ${expr} }}${unit};`;
}

function ifSet(id, inner) {
  return `{%- if s.${id} != blank -%}${inner}{%- endif -%}`;
}

function buildStyle(has) {
  const mobile = [];
  const desktop = [];
  const always = [];

  if (has('padding_top')) desktop.push(v('pt', 's.padding_top', 'px'));
  if (has('padding_bottom')) desktop.push(v('pb', 's.padding_bottom', 'px'));
  if (has('padding_top_mobile')) mobile.push(v('pt', 's.padding_top_mobile', 'px'));
  else if (has('padding_top')) mobile.push(v('pt', 's.padding_top | times: 0.6 | round', 'px'));
  if (has('padding_bottom_mobile')) mobile.push(v('pb', 's.padding_bottom_mobile', 'px'));
  else if (has('padding_bottom')) mobile.push(v('pb', 's.padding_bottom | times: 0.6 | round', 'px'));
  if (has('padding_x')) {
    desktop.push(v('px', 's.padding_x', 'px'));
    mobile.push(v('px', 's.padding_x | at_most: 20', 'px'));
  }
  if (has('margin_top')) desktop.push(v('mt', 's.margin_top', 'px'));
  if (has('margin_bottom')) desktop.push(v('mb', 's.margin_bottom', 'px'));
  if (has('margin_top')) mobile.push(v('mt', 's.margin_top | times: 0.7 | round', 'px'));
  if (has('margin_bottom')) mobile.push(v('mb', 's.margin_bottom | times: 0.7 | round', 'px'));
  if (has('max_width')) always.push(v('max', 's.max_width', 'px'));
  if (has('radius')) always.push(v('radius', 's.radius', 'px'));
  if (has('heading_size')) desktop.push(v('h', 's.heading_size', 'px'));
  if (has('heading_size_mobile')) mobile.push(v('h', 's.heading_size_mobile', 'px'));
  if (has('body_size')) {
    desktop.push(v('body', 's.body_size', 'px'));
    mobile.push(`--wb-body: {{ s.body_size | times: 0.94 | round: 1 }}px;`);
  }
  if (has('button_radius')) always.push(v('btn-radius', 's.button_radius', 'px'));

  if (has('bg_color')) always.push(ifSet('bg_color', v('bg', 's.bg_color')));
  if (has('text_color')) always.push(ifSet('text_color', v('text', 's.text_color')));
  if (has('accent_color')) always.push(ifSet('accent_color', v('accent', 's.accent_color')));
  if (has('button_bg')) always.push(ifSet('button_bg', v('btn-bg', 's.button_bg')));
  if (has('button_text')) always.push(ifSet('button_text', v('btn-text', 's.button_text')));

  const lines = [];
  lines.push('{% style %}');
  lines.push(`  #wb-{{ uid }} { ${always.join(' ')} ${mobile.join(' ')} }`);
  lines.push(`  @media screen and (min-width: 750px) { #wb-{{ uid }} { ${desktop.join(' ')} } }`);
  if (has('bg_gradient')) {
    lines.push(`  {%- if s.bg_gradient != blank -%} #wb-{{ uid }} { --wb-bg: {{ s.bg_gradient }}; } {%- endif -%}`);
  }
  if (has('heading_font_custom') && has('heading_font')) {
    lines.push(
      `  {%- if s.heading_font_custom -%} {{ s.heading_font | font_face: font_display: 'swap' }} #wb-{{ uid }} { --wb-h-font: {{ s.heading_font.family }}, {{ s.heading_font.fallback_families }}; --wb-h-weight: {{ s.heading_font.weight }}; --wb-h-style: {{ s.heading_font.style }}; } {%- endif -%}`
    );
  }
  if (has('custom_css')) {
    lines.push(`  {%- if s.custom_css != blank -%} #wb-{{ uid }} { {{ s.custom_css }} } {%- endif -%}`);
  }
  lines.push('{% endstyle %}');
  return lines.join('\n');
}

function wrapperOpen(handle, has, attributes) {
  const classes = [`wb-s wb-${handle}`];
  if (has('section_width')) classes.push('wb-s--{{ s.section_width }}');
  if (has('button_style')) classes.push('wb-btns--{{ s.button_style }}');
  if (has('content_align')) classes.push('wb-align--{{ s.content_align }}');
  if (has('hide_mobile')) classes.push('{% if s.hide_mobile %} wb-hide-m{% endif %}');
  if (has('hide_desktop')) classes.push('{% if s.hide_desktop %} wb-hide-d{% endif %}');
  const anim = has('animation') ? ' data-anim="{{ s.animation }}"' : '';
  const anchor = has('anchor_id')
    ? `\n  {%- if s.anchor_id != blank -%}<span class="wb-anchor" id="{{ s.anchor_id | handle }}"></span>{%- endif -%}`
    : '';
  return `<wb-section id="wb-{{ uid }}" class="${classes.join(' ').replace(/ \{%/g, '{%')}"${anim}${attributes ? ' ' + attributes : ''}>${anchor}\n<div class="wb-s__inner">`;
}

const WRAPPER_CLOSE = '</div>\n</wb-section>';

module.exports = { buildStyle, wrapperOpen, WRAPPER_CLOSE };
