// 2D canvases whose picture is needed again later (texture sources, the minimap's ground): kept in main memory. By
// default the browser keeps them on the graphics card; when the graphics process dies they come back empty, and the
// ground and the buildings were black after the picture returned (2026-12-22, see gl-guard.js). It also spares the
// graphics card a second copy of every generated texture.
export const CPU2D = { willReadFrequently: true };
