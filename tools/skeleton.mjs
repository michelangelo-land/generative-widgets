// Deterministic spec skeleton: the app knows the primitive and the numbers.
// The model only fills the empty text slots.
const ICONS = {
  water: 'drop.fill',
  streak: 'flame.fill',
  progress: 'chart.bar.fill',
  spark: 'sparkles',
  friday: 'calendar',
};

export function buildSkeleton(item, state) {
  const blocks = [];

  if (state.progress_value !== undefined) {
    blocks.push({ type: 'progress', value: state.progress_value, label: state.label });
  } else if (state.metric_value !== undefined) {
    blocks.push({
      type: 'metric',
      value: state.metric_value,
      unit: state.unit,
      label: state.label,
    });
  }

  blocks.push({ type: 'text', text: '', style: blocks.length > 0 ? 'caption' : 'large' });

  const icon = ICONS[item.id];
  if (icon) blocks.push({ type: 'iconRow', icons: [icon] });

  return { v: 0, title: '', accent: '#256BC0', blocks };
}

export function fillSkeleton(skeleton, copy) {
  const blocks = skeleton.blocks.map((block) =>
    block.type === 'text' && block.text === '' ? { ...block, text: copy.line } : block,
  );
  return { ...skeleton, title: copy.title, blocks };
}
