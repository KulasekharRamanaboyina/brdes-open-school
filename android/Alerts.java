package org.brdes.school;
import android.app.*;
import android.content.Intent;
import java.io.*;
import java.net.*;

public class Alerts extends Service {
 private NotificationManager manager;
 private volatile Thread worker;
 private Notification.Builder notification(String channel,String text){
  Intent open=new Intent(this,School.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  return new Notification.Builder(this,channel)
   .setSmallIcon(android.R.drawable.ic_dialog_info)
   .setContentTitle("BRDES Open School").setContentText(text)
   .setContentIntent(PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE));
 }
 public android.os.IBinder onBind(Intent i){return null;}
 public void onCreate(){
  manager=getSystemService(NotificationManager.class);
  manager.createNotificationChannel(new NotificationChannel("live","School connection",NotificationManager.IMPORTANCE_LOW));
  manager.createNotificationChannel(new NotificationChannel("alerts","School updates",NotificationManager.IMPORTANCE_DEFAULT));
 }
 public int onStartCommand(Intent intent,int flags,int startId){
  startForeground(1,notification("live","Live alerts enabled · Tap to open school").setOngoing(true).build());
  if(worker!=null)worker.interrupt();
  String site=intent.getStringExtra("site"),cookie=intent.getStringExtra("cookie");
  worker=new Thread(()->listen(site,cookie,startId));
  worker.start();
  return START_NOT_STICKY;
 }
 private void listen(String site,String cookie,int startId){
  String last="";
  long until=System.currentTimeMillis()+43200000L;
  while(worker==Thread.currentThread()&&System.currentTimeMillis()<until){
   HttpURLConnection conn=null;
   try{
    conn=(HttpURLConnection)new URL(site+"/alerts/stream").openConnection();
    conn.setInstanceFollowRedirects(false);
    conn.setRequestProperty("Cookie",cookie);
    conn.setConnectTimeout(15000);
    conn.setReadTimeout(45000);
    int response=conn.getResponseCode();
    if(response==401||response==403)break;
    if(response!=200)throw new IOException();
    try(BufferedReader in=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
     String line;
     while((line=in.readLine())!=null && worker==Thread.currentThread()){
      if(line.startsWith("data: ")&&!line.equals(last)){
       last=line;
       manager.notify(2,notification("alerts","You have unread notifications.").setAutoCancel(true).build());
      }
     }
    }
   }catch(IOException ignored){}finally{if(conn!=null)conn.disconnect();}
   try{Thread.sleep(10000);}catch(InterruptedException e){return;}
  }
  stopSelf(startId);
 }
 public void onDestroy(){
  Thread old=worker;worker=null;
  if(old!=null)old.interrupt();
  manager.cancel(2);
  super.onDestroy();
 }
}
