const fs = require('node:fs/promises')
const path = require('node:path')
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins')

const widgetLayout = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/kairo_widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="14dp"
    android:background="@drawable/kairo_widget_background">
    <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content"
        android:orientation="horizontal" android:gravity="center_vertical">
        <ImageView android:layout_width="28dp" android:layout_height="28dp"
            android:src="@mipmap/ic_launcher" android:contentDescription="KAIRO" />
        <TextView android:layout_width="wrap_content" android:layout_height="wrap_content"
            android:layout_marginStart="8dp" android:text="KAIRO" android:textColor="#F4F1FF"
            android:textSize="16sp" android:textStyle="bold" />
    </LinearLayout>
    <TextView android:layout_width="match_parent" android:layout_height="wrap_content"
        android:layout_marginTop="7dp" android:text="Balance hidden" android:textColor="#F4F1FF"
        android:textSize="17sp" android:textStyle="bold" />
    <TextView android:layout_width="match_parent" android:layout_height="wrap_content"
        android:text="Open KAIRO for current market data" android:textColor="#A9A5C4"
        android:textSize="12sp" />
    <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content"
        android:layout_marginTop="9dp" android:orientation="horizontal">
        <TextView android:id="@+id/kairo_widget_markets" android:layout_width="0dp"
            android:layout_height="36dp" android:layout_weight="1" android:gravity="center"
            android:background="@drawable/kairo_widget_button" android:text="Markets"
            android:textColor="#0D0D18" android:textSize="13sp" android:textStyle="bold" />
        <TextView android:id="@+id/kairo_widget_portfolio" android:layout_width="0dp"
            android:layout_height="36dp" android:layout_weight="1" android:layout_marginStart="8dp"
            android:gravity="center" android:background="@drawable/kairo_widget_button"
            android:text="Portfolio" android:textColor="#0D0D18" android:textSize="13sp"
            android:textStyle="bold" />
    </LinearLayout>
    <TextView android:id="@+id/kairo_widget_updated" android:layout_width="match_parent"
        android:layout_height="wrap_content" android:layout_marginTop="6dp"
        android:text="Widget ready" android:textColor="#A9A5C4" android:textSize="10sp" />
</LinearLayout>
`

const widgetInfo = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp" android:minHeight="155dp"
    android:minResizeWidth="180dp" android:minResizeHeight="140dp"
    android:initialLayout="@layout/kairo_widget"
    android:previewImage="@mipmap/ic_launcher"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen"
    android:updatePeriodMillis="0" />
`

const widgetBackground = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#171625" />
    <stroke android:width="1dp" android:color="#39334F" />
    <corners android:radius="18dp" />
</shape>
`

const widgetButton = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#C8B7FF" />
    <corners android:radius="10dp" />
</shape>
`

function providerSource(packageName) {
  return `package ${packageName}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import java.text.DateFormat
import java.util.Date

class KairoWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    widgetIds.forEach { id ->
      val views = RemoteViews(context.packageName, R.layout.kairo_widget)
      views.setTextViewText(
        R.id.kairo_widget_updated,
        "Widget updated " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date())
      )
      views.setOnClickPendingIntent(R.id.kairo_widget_root, openTab(context, id, "Home", 0))
      views.setOnClickPendingIntent(R.id.kairo_widget_markets, openTab(context, id, "Markets", 1))
      views.setOnClickPendingIntent(R.id.kairo_widget_portfolio, openTab(context, id, "Portfolio", 2))
      manager.updateAppWidget(id, views)
    }
  }

  private fun openTab(context: Context, widgetId: Int, tab: String, action: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("kairo:///?tab=$tab"), context, MainActivity::class.java)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context, widgetId * 10 + action, intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }
}
`
}

async function writeResource(root, relative, contents) {
  const destination = path.join(root, relative)
  await fs.mkdir(path.dirname(destination), { recursive: true })
  await fs.writeFile(destination, contents)
}

module.exports = function withKairoWidget(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application[0]
    application.receiver = application.receiver || []
    const name = '.KairoWidgetProvider'
    if (!application.receiver.some((item) => item.$['android:name'] === name)) {
      application.receiver.push({
        $: { 'android:name': name, 'android:exported': 'true', 'android:label': 'KAIRO Quick View' },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
        'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/kairo_widget_info' } }],
      })
    }
    return mod
  })

  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const root = path.join(mod.modRequest.projectRoot, 'android', 'app', 'src', 'main')
      const packageName = mod.android?.package || 'com.anonymous.kairo'
      await Promise.all([
        writeResource(root, 'res/layout/kairo_widget.xml', widgetLayout),
        writeResource(root, 'res/xml/kairo_widget_info.xml', widgetInfo),
        writeResource(root, 'res/drawable/kairo_widget_background.xml', widgetBackground),
        writeResource(root, 'res/drawable/kairo_widget_button.xml', widgetButton),
        writeResource(root, `java/${packageName.replaceAll('.', '/')}/KairoWidgetProvider.kt`, providerSource(packageName)),
      ])
      return mod
    },
  ])
}
