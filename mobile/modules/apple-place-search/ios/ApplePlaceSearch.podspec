Pod::Spec.new do |s|
  s.name           = 'ApplePlaceSearch'
  s.version        = '1.0.0'
  s.summary        = 'Business search with MapKit'
  s.description    = 'Business search with MapKit'
  s.license        = 'UNLICENSED'
  s.author         = 'GoDoggyDate'
  s.homepage       = 'https://godoggydate.com'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MapKit'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
