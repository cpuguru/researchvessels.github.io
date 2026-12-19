// If the viewer library cannot load, the plain preview picture stays in place.
if (window.OpenSeadragon) {
  document.getElementById("fallback").remove();
  OpenSeadragon({
    id: "viewer",
    prefixUrl: "vendor/openseadragon/images/",
    drawer: "canvas",
    showNavigator: true,
    maxZoomPixelRatio: 2,
    // Same values as endeavour.dzi, written here so the page also opens by double-click.
    tileSources: {
      Image: {
        xmlns: "http://schemas.microsoft.com/deepzoom/2008",
        Url: "endeavour_files/",
        Format: "jpg",
        Overlap: "1",
        TileSize: "254",
        Size: { Width: "4983", Height: "7564" }
      }
    }
  });
}
