// Shared setting groups added to EVERY section by scripts/build.js.
// This is the "same architecture" layer: every section gets the same spacing,
// layout, color, typography, button and visibility controls, with the same ids,
// so merchants learn the panel once and every section behaves the same way.
//
// lite: true  -> also included in the app-block version (app blocks are capped at
//                25 settings, so the lite set is kept to 16).
// Theme-check caps a section at 40 top-level settings, so the full set is 29,
// leaving 11 for each section's own content settings. Repeating content
// (slides, FAQs, cards) goes in blocks, whose settings don't count.
//
// A section can override any default via "defaults" in its section.json, or drop
// a shared setting with "exclude".

const GROUPS = [
  {
    header: 'Spacing',
    settings: [
      { type: 'range', id: 'padding_top', label: 'Padding top', min: 0, max: 200, step: 4, unit: 'px', default: 64, lite: true },
      { type: 'range', id: 'padding_bottom', label: 'Padding bottom', min: 0, max: 200, step: 4, unit: 'px', default: 64, lite: true },
      { type: 'range', id: 'padding_top_mobile', label: 'Padding top — mobile', min: 0, max: 160, step: 4, unit: 'px', default: 40, lite: true },
      { type: 'range', id: 'padding_bottom_mobile', label: 'Padding bottom — mobile', min: 0, max: 160, step: 4, unit: 'px', default: 40, lite: true },
      { type: 'range', id: 'padding_x', label: 'Padding sides', min: 0, max: 120, step: 4, unit: 'px', default: 24 },
      { type: 'range', id: 'margin_top', label: 'Margin top', min: 0, max: 160, step: 4, unit: 'px', default: 0, lite: true },
      { type: 'range', id: 'margin_bottom', label: 'Margin bottom', min: 0, max: 160, step: 4, unit: 'px', default: 0, lite: true }
    ]
  },
  {
    header: 'Layout',
    settings: [
      {
        type: 'select', id: 'section_width', label: 'Section width', default: 'full', lite: true,
        options: [
          { value: 'full', label: 'Full width background' },
          { value: 'boxed', label: 'Boxed' },
          { value: 'edge', label: 'Edge to edge content' }
        ]
      },
      { type: 'range', id: 'max_width', label: 'Content max width', min: 600, max: 1800, step: 20, unit: 'px', default: 1200, lite: true },
      {
        type: 'select', id: 'content_align', label: 'Text alignment', default: 'left',
        options: [
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Center' },
          { value: 'right', label: 'Right' }
        ]
      }
    ]
  },
  {
    header: 'Colors',
    info: 'Leave colors empty to use your theme colors.',
    settings: [
      { type: 'color', id: 'bg_color', label: 'Background', lite: true },
      { type: 'color_background', id: 'bg_gradient', label: 'Background gradient', info: 'Overrides the background color.' },
      { type: 'color', id: 'text_color', label: 'Text', lite: true },
      { type: 'color', id: 'accent_color', label: 'Accent', info: 'Used for buttons, labels and highlights.', lite: true },
      { type: 'range', id: 'radius', label: 'Corner roundness', min: 0, max: 60, step: 2, unit: 'px', default: 0 }
    ]
  },
  {
    header: 'Typography',
    settings: [
      { type: 'checkbox', id: 'heading_font_custom', label: 'Use a custom heading font', default: false },
      { type: 'font_picker', id: 'heading_font', label: 'Heading font', default: 'assistant_n7', visible_if: '{{ section.settings.heading_font_custom }}' },
      { type: 'range', id: 'heading_size', label: 'Heading size', min: 16, max: 120, step: 2, unit: 'px', default: 40, lite: true },
      { type: 'range', id: 'heading_size_mobile', label: 'Heading size — mobile', min: 14, max: 80, step: 2, unit: 'px', default: 30, lite: true },
      { type: 'range', id: 'body_size', label: 'Text size', min: 12, max: 28, step: 1, unit: 'px', default: 16 }
    ]
  },
  {
    header: 'Buttons',
    settings: [
      {
        type: 'select', id: 'button_style', label: 'Button style', default: 'fill', lite: true,
        options: [
          { value: 'fill', label: 'Filled' },
          { value: 'outline', label: 'Outline' },
          { value: 'link', label: 'Text link' }
        ]
      },
      { type: 'color', id: 'button_bg', label: 'Button color', info: 'Empty uses the accent color.' },
      { type: 'color', id: 'button_text', label: 'Button text color' },
      { type: 'range', id: 'button_radius', label: 'Button roundness', min: 0, max: 60, step: 2, unit: 'px', default: 6, lite: true }
    ]
  },
  {
    header: 'Animation & visibility',
    settings: [
      {
        type: 'select', id: 'animation', label: 'Entrance animation', default: 'fade-up', lite: true,
        options: [
          { value: 'none', label: 'None' },
          { value: 'fade-up', label: 'Fade up' },
          { value: 'fade', label: 'Fade in' },
          { value: 'zoom', label: 'Zoom in' }
        ]
      },
      { type: 'checkbox', id: 'hide_mobile', label: 'Hide on mobile', default: false },
      { type: 'checkbox', id: 'hide_desktop', label: 'Hide on desktop', default: false },
      { type: 'text', id: 'anchor_id', label: 'Anchor ID', info: 'Link to this section with #your-id.' },
      { type: 'textarea', id: 'custom_css', label: 'Custom CSS', info: 'Applies only to this section. Example: h2 { letter-spacing: 2px; }' }
    ]
  }
];

const ALL_SHARED_IDS = GROUPS.flatMap((g) => g.settings.map((s) => s.id));

module.exports = { GROUPS, ALL_SHARED_IDS };
