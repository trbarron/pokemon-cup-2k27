export default { name: 'Random Randy', decide: (view, { rng }) => rng.random(view.legal.length) };
