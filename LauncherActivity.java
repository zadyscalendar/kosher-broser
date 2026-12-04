// Replace the getLaunchingUrl() method in the LauncherActivity.java that PWABuilder generated.
// Keep the generated "package" line and the rest of the file.
// Make sure the file imports android.net.Uri.

    private static final String HOME_HOST = "YOUR_PROJECT.vercel.app"; // no https://, no slash

    @Override
    protected Uri getLaunchingUrl() {
        Uri incoming = getIntent().getData();
        if (incoming != null) {
            String scheme = incoming.getScheme();
            boolean web = "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
            if (web && !HOME_HOST.equalsIgnoreCase(incoming.getHost())) {
                // Never open an outside link directly: hand it to the filter.
                return new Uri.Builder()
                        .scheme("https")
                        .authority(HOME_HOST)
                        .path("/")
                        .appendQueryParameter("url", incoming.toString())
                        .build();
            }
        }
        return super.getLaunchingUrl();
    }
