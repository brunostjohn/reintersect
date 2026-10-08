Pod::Spec.new do |s|
  s.name           = 'ScrollEdgeEffect'
  s.version        = '1.0.0'
  s.summary        = 'Native iOS scroll edge effects behind floating React Native views'
  s.description    = 'Attaches UIScrollEdgeElementContainerInteraction to the nearest content scroll view'
  s.license        = 'UNLICENSED'
  s.author         = 'Reintersect'
  s.homepage       = 'https://reintersect.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/expo/expo.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
