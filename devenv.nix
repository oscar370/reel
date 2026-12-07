{
  pkgs,
  lib,
  config,
  ...
}:
{
  # https://devenv.sh/languages/
  languages = {
    javascript = {
      enable = true;
      npm.enable = true;
    };
  };

  # https://devenv.sh/packages/
  packages = with pkgs; [
    glib
    gtk4
    libadwaita
    libglycin
    gst_all_1.gstreamer
    pkg-config
    gobject-introspection
    libseccomp
    lcms2
    fontconfig
    glycin-loaders
    meson
    ninja
    desktop-file-utils
    blueprint-compiler
    adwaita-icon-theme
    bubblewrap
    gjs
  ];

  # https://devenv.sh/scripts/
  scripts.build.exec = ''
    cd "$DEVENV_ROOT"
    if [ ! -d build ]; then
      meson setup build --prefix="$DEVENV_ROOT/build/install"
    fi
    meson compile -C build
  '';

  scripts.dev.exec = ''
    cd "$DEVENV_ROOT"
    build
    meson install -C build
    exec build/install/bin/io.github.oscar370.Reel "$@"
  '';

  # See full reference at https://devenv.sh/reference/options/
}
