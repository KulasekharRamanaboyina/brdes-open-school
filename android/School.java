package org.brdes.school;
import android.app.*;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import android.webkit.*;
import android.net.Uri;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.content.SharedPreferences;

public class School extends Activity {
 WebView web;
 String exportUrl;
 void exportFile(Uri target,String source){
  String cookie=CookieManager.getInstance().getCookie(source);
  if(cookie==null)return;
  new Thread(()->{
   java.net.HttpURLConnection connection=null;
   try{
    connection=(java.net.HttpURLConnection)new java.net.URL(source).openConnection();
    connection.setInstanceFollowRedirects(false);
    connection.setRequestProperty("Cookie",cookie);
    connection.setConnectTimeout(15000);connection.setReadTimeout(30000);
    if(connection.getResponseCode()!=200)throw new java.io.IOException();
    try(java.io.InputStream stream=connection.getInputStream();java.io.OutputStream out=getContentResolver().openOutputStream(target,"wt")){
     byte[] buffer=new byte[16384];int n;
     while((n=stream.read(buffer))!=-1)out.write(buffer,0,n);
    }
    runOnUiThread(()->Toast.makeText(this,"File saved",Toast.LENGTH_SHORT).show());
   }catch(Exception e){
    runOnUiThread(()->Toast.makeText(this,"Unable to save. Check your connection and sign in again.",Toast.LENGTH_LONG).show());
   }finally{if(connection!=null)connection.disconnect();}
  }).start();
 }
 ValueCallback<Uri[]> photoCallback;
 protected void onActivityResult(int request,int result,android.content.Intent data){
  super.onActivityResult(request,result,data);
  if(request==43&&exportUrl!=null){
   if(result==RESULT_OK&&data!=null&&data.getData()!=null)exportFile(data.getData(),exportUrl);
   exportUrl=null;
  }
  if(request==42 && photoCallback!=null){
   Uri uri=result==RESULT_OK && data!=null?data.getData():null;
   photoCallback.onReceiveValue(uri!=null && "content".equals(uri.getScheme())?new Uri[]{uri}:null);
   photoCallback=null;
  }
 }
 SharedPreferences prefs;
 String alertSite;
 void startAlerts(){
  if(android.os.Build.VERSION.SDK_INT>=33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
   requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},55);return;
  }
  String cookie=CookieManager.getInstance().getCookie(alertSite);
  if(cookie==null)return;
  startForegroundService(new android.content.Intent(this,Alerts.class).putExtra("site",alertSite).putExtra("cookie",cookie));
 }
 public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
  super.onRequestPermissionsResult(request,permissions,grants);
  if(request==55 && grants.length>0 && grants[0]==0 && alertSite!=null)startAlerts();
 }
 LinearLayout root;
 public void onCreate(Bundle b){
  super.onCreate(b);
  prefs=getSharedPreferences("school",0);
  root=new LinearLayout(this);
  root.setOrientation(LinearLayout.VERTICAL);
  root.setOnApplyWindowInsetsListener((v,i)->{
   v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
  });
  setContentView(root);
  String site=prefs.getString("url","");
  if(site.isEmpty())setup();else open(site);
 }
 void setup(){
  root.removeAllViews();
  root.setGravity(Gravity.CENTER);
  ImageView seal=new ImageView(this);
  seal.setImageResource(getApplicationInfo().icon);
  seal.setScaleType(ImageView.ScaleType.FIT_CENTER);
  root.addView(seal,-1,(int)(140*getResources().getDisplayMetrics().density));
  TextView title=new TextView(this);
  title.setText("BRDES Open School");title.setTextSize(25);title.setTextColor(Color.rgb(0,95,94));root.addView(title);
  EditText url=new EditText(this);url.setHint("https://your-school-domain");url.setSingleLine(true);url.setInputType(17);
  root.addView(url,-2,-2);
  Button go=new Button(this);go.setText("Connect to school");root.addView(go);
  TextView help=new TextView(this);help.setText("Use the HTTPS address provided by your school.");help.setGravity(Gravity.CENTER);root.addView(help);
  Button local=new Button(this);
  local.setText("Local USB preview");
  local.setOnClickListener(v->open("http://localhost:3000"));
  root.addView(local);
  go.setOnClickListener(v->{
   Uri u=Uri.parse(url.getText().toString().trim());
   if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null){url.setError("Enter a valid HTTPS address");return;}
   String site="https://"+u.getAuthority();
   prefs.edit().putString("url",site).apply();open(site);
  });
 }
 void open(String site){
  root.removeAllViews();
  web=new WebView(this);
  web.getSettings().setUserAgentString(web.getSettings().getUserAgentString()+" BRDES/1.5");
  web.setVerticalScrollBarEnabled(false);
  web.setHorizontalScrollBarEnabled(false);
  web.getSettings().setJavaScriptEnabled(true);
  web.getSettings().setAllowFileAccess(false);
  web.getSettings().setAllowContentAccess(false);
  web.setDownloadListener((url,agent,disposition,mime,length)->{
   Uri uri=Uri.parse(url);
   if(!site.equals(uri.getScheme()+"://"+uri.getAuthority())||!(uri.getPath().startsWith("/files/")||uri.getPath().startsWith("/document/")))return;
   android.content.Intent save=new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
   save.addCategory(android.content.Intent.CATEGORY_OPENABLE);
   save.setType(mime==null?"application/octet-stream":mime);
   save.putExtra(android.content.Intent.EXTRA_TITLE,URLUtil.guessFileName(url,disposition,mime));
   exportUrl=url;
   try{startActivityForResult(save,43);}catch(android.content.ActivityNotFoundException ex){exportUrl=null;}
  });
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(photoCallback!=null)photoCallback.onReceiveValue(null);
    photoCallback=cb;
    android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
    picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
    String types=java.util.Arrays.toString(params.getAcceptTypes());
    if(types.contains("csv")||types.contains("xlsx")||types.contains("spreadsheet")){
     picker.setType("*/*");
     picker.putExtra(android.content.Intent.EXTRA_MIME_TYPES,new String[]{"text/csv","text/plain","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    }else if(java.util.Arrays.toString(params.getAcceptTypes()).contains("application/pdf")){
     picker.setType("*/*");
     picker.putExtra(android.content.Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","application/pdf"});
    }else picker.setType("image/*");
    try{startActivityForResult(picker,42);}
    catch(android.content.ActivityNotFoundException ex){photoCallback=null;cb.onReceiveValue(null);}
    return true;
   }
  });
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();
    if(site.equals(u.getScheme()+"://"+u.getAuthority())&&r.isForMainFrame()&&r.hasGesture()){
     if("/android-alerts/start".equals(u.getPath())){alertSite=site;startAlerts();return true;}
     if("/android-alerts/stop".equals(u.getPath())){stopService(new android.content.Intent(School.this,Alerts.class));return true;}
    }
    return !site.equals(u.getScheme()+"://"+u.getAuthority());
   }
   public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError err){
    if(r.isForMainFrame())setup();
   }
  });
  root.addView(web,-1,-1);web.loadUrl(site);
 }
 public void onBackPressed(){
  if(web!=null&&web.getParent()!=null&&web.canGoBack())web.goBack();else super.onBackPressed();
 }
}
