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
    libglycin-gtk4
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
    shared-mime-info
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

    export XDG_DATA_DIRS="$DEVENV_ROOT/build/install/share:''${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"

    if [ -d "$DEVENV_ROOT/build/install/share/glib-2.0/schemas" ]; then
      export GSETTINGS_SCHEMA_DIR="$DEVENV_ROOT/build/install/share/glib-2.0/schemas''${GSETTINGS_SCHEMA_DIR:+:$GSETTINGS_SCHEMA_DIR}"
    fi

    # GApplication is single-instance: replace the previous development app.
    pkill -f "$DEVENV_ROOT/build/install/share/io.github.oscar370.Reel/main.js" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      pgrep -f "$DEVENV_ROOT/build/install/share/io.github.oscar370.Reel/main.js" >/dev/null 2>&1 || break
      sleep 0.1
    done

    exec build/install/bin/io.github.oscar370.Reel "$@"
  '';

  # See full reference at https://devenv.sh/reference/options/
}
