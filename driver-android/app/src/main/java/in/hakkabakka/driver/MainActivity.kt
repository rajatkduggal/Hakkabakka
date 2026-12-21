package `in`.hakkabakka.driver
import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.media.Ringtone
import android.media.RingtoneManager
import android.webkit.*
import android.widget.Toast

class MainActivity : Activity() {
 private lateinit var web: WebView
 private val prefs by lazy { getSharedPreferences("hb_driver", MODE_PRIVATE) }
 private var offerBell: Ringtone? = null
 override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState)
  web=WebView(this); web.settings.javaScriptEnabled=true; web.settings.domStorageEnabled=true; web.settings.setGeolocationEnabled(true)
  web.webViewClient=WebViewClient(); web.webChromeClient=WebChromeClient(); web.addJavascriptInterface(DriverBridge(),"AndroidDriver")
  setContentView(web); web.loadUrl("https://hakkabakka-driver.mail-marvelgroup.workers.dev/"); requestForegroundPermissions()
 }
 private fun requestForegroundPermissions() {
  val p=mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION)
  if(Build.VERSION.SDK_INT>=33)p.add(Manifest.permission.POST_NOTIFICATIONS)
  val missing=p.filter{checkSelfPermission(it)!=android.content.pm.PackageManager.PERMISSION_GRANTED}
  if(missing.isNotEmpty())requestPermissions(missing.toTypedArray(),101)
 }
 private fun backgroundAllowed()=Build.VERSION.SDK_INT<29 || checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)==android.content.pm.PackageManager.PERMISSION_GRANTED
 private inner class DriverBridge {
  @JavascriptInterface fun setSession(token:String){prefs.edit().putString("token",token).apply()}
  @JavascriptInterface fun setOnline(online:Boolean) {
   if(!online){prefs.edit().putBoolean("online",false).apply();stopService(Intent(this@MainActivity,LocationService::class.java));return}
   if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){runOnUiThread{requestForegroundPermissions();Toast.makeText(this@MainActivity,"Location permission is required.",Toast.LENGTH_LONG).show()};return}
   if(!backgroundAllowed()){runOnUiThread{AlertDialog.Builder(this@MainActivity).setTitle("Allow location all the time").setMessage("For screen-off tracking, open App Permissions → Location → Allow all the time. Return and tap Go Online again.").setPositiveButton("Open settings"){_,_->startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:$packageName")))}.setNegativeButton("Cancel",null).show()};return}
   val token=prefs.getString("token",null);if(token.isNullOrBlank()){runOnUiThread{Toast.makeText(this@MainActivity,"Please login again.",Toast.LENGTH_LONG).show()};return}
   prefs.edit().putBoolean("online",true).apply();val i=Intent(this@MainActivity,LocationService::class.java)
   if(Build.VERSION.SDK_INT>=26)startForegroundService(i) else startService(i)
  }
  @JavascriptInterface fun startBell(){ runOnUiThread { try { if(offerBell?.isPlaying==true)return@runOnUiThread; val uri=RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION); offerBell=RingtoneManager.getRingtone(this@MainActivity,uri); if(Build.VERSION.SDK_INT>=28)offerBell?.isLooping=true; offerBell?.play() } catch(_:Exception){} } }
  @JavascriptInterface fun stopBell(){ runOnUiThread { try { offerBell?.stop() }catch(_:Exception){}; offerBell=null } }
  @JavascriptInterface fun clearSession(){stopBell();prefs.edit().clear().apply();stopService(Intent(this@MainActivity,LocationService::class.java))}
 }
 override fun onBackPressed(){if(::web.isInitialized&&web.canGoBack())web.goBack() else super.onBackPressed()}
}
