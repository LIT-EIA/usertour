// moment's locale files register themselves on import and ship no type declarations.
// Needed for side-effect imports like `import 'moment/locale/fr'` under TypeScript 5.6+
// (noUncheckedSideEffectImports).
declare module 'moment/locale/*';
