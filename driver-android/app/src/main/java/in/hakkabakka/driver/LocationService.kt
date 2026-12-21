package `in`.hakkabakka.driver
import android.app.*
import android.content.Context
import android.content.Intent
import android.location.*
import android.os.*
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class LocationService:Service(),LocationListener {
 private val executor=Executors.newSingleThreadExecutor()
 private lateinit var manager:LocationManager
 private val prefs by lazy{getSharedPreferences("hb_driver",Context.MODE_PRIVATE)}
 override fun onCreate(){super.onCreate();manager=getSystemService(LOCATION_SERVICE) as LocationManager;createChannel();startForeground(701,notification("Sharing live delivery location"))}
 override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
  if(!prefs.getBoolean("online",false)||prefs.getString("token",null).isNullOrBlank()){stopSelf();return START_NOT_STICKY}
  try{if(manager.isProviderEnabled(LocationManager.GPS_PROVIDER))manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,15000L,10f,this,Looper.getMainLooper());if(manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER))manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,20000L,20f,this,Looper.getMainLooper())}catch(_:SecurityException){stopSelf();return START_NOT_STICKY}
  return START_STICKY
 }
 override fun onLocationChanged(location:Location){
  val token=prefs.getString("token",null)?:return
  executor.execute{var conn:HttpURLConnection?=null;try{
   conn=(URL("https://hakkabakka-driver.mail-marvelgroup.workers.dev/api/location").openConnection() as HttpURLConnection).apply{requestMethod="POST";connectTimeout=10000;readTimeout=10000;doOutput=true;setRequestProperty("Content-Type","application/json");setRequestProperty("Authorization","Bearer $token")}
   val body="""{"latitude":${location.latitude},"longitude":${location.longitude},"accuracy":${location.accuracy}}"""
   conn.outputStream.use{it.write(body.toByteArray(Charsets.UTF_8))}
   if(conn.responseCode !in 200..299)getSystemService(NotificationManager::class.java).notify(701,notification("Location update issue — open Driver App"))
  }catch(_:Exception){getSystemService(NotificationManager::class.java).notify(701,notification("Network unavailable — retrying location"))}finally{conn?.disconnect()}}
 }
 override fun onProviderDisabled(provider:String){getSystemService(NotificationManager::class.java).notify(701,notification("Turn on phone location to continue"))}
 override fun onProviderEnabled(provider:String){}
 @Deprecated("Deprecated in Java") override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?){}
 private fun createChannel(){if(Build.VERSION.SDK_INT>=26)getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("hb_driver_location","Driver live location",NotificationManager.IMPORTANCE_LOW))}
 private fun notification(message:String):Notification{val b=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,"hb_driver_location") else Notification.Builder(this);return b.setContentTitle("HakkaBakka Driver — Online").setContentText(message).setOngoing(true).setSmallIcon(android.R.drawable.ic_menu_mylocation).build()}
 override fun onDestroy(){try{manager.removeUpdates(this)}catch(_:Exception){};executor.shutdown();super.onDestroy()}
 override fun onBind(intent:Intent?):IBinder?=null
}
