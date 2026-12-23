// The part of Node-API our two helpers use, declared here so they build with nothing but the Visual
// Studio C++ tools: no node-gyp, no Python, no headers to download (scripts/build-native.mjs).
//
// Node-API is a stable binary interface: these names, types and numbers never change
// (https://nodejs.org/api/n-api.html). Each function is looked up in the running program itself,
// which exports them all, whatever the program is called: electron.exe in dev, Howl.exe packed.
#pragma once

#include <windows.h>

#include <cstddef>
#include <cstdint>

struct napi_env__;
struct napi_value__;
struct napi_deferred__;
struct napi_async_work__;
struct napi_callback_info__;
typedef napi_env__* napi_env;
typedef napi_value__* napi_value;
typedef napi_deferred__* napi_deferred;
typedef napi_async_work__* napi_async_work;
typedef napi_callback_info__* napi_callback_info;

// Only success is ever told apart from the rest.
typedef enum { napi_ok = 0, napi_generic_failure = 9 } napi_status;
typedef enum { napi_default = 0 } napi_property_attributes;

typedef napi_value(__cdecl* napi_callback)(napi_env env, napi_callback_info info);
typedef void(__cdecl* napi_async_execute_callback)(napi_env env, void* data);
typedef void(__cdecl* napi_async_complete_callback)(napi_env env, napi_status status, void* data);

typedef struct {
  const char* utf8name;
  napi_value name;
  napi_callback method;
  napi_callback getter;
  napi_callback setter;
  napi_value value;
  napi_property_attributes attributes;
  void* data;
} napi_property_descriptor;

#define NAPI_AUTO_LENGTH SIZE_MAX

// Declares one function that finds its real address on first use.
#define HOWL_NAPI(name, params, args)                                                    \
  inline napi_status name params {                                                       \
    typedef napi_status(__cdecl* Function) params;                                       \
    static const Function function =                                                     \
        reinterpret_cast<Function>(GetProcAddress(GetModuleHandleW(nullptr), #name));    \
    return function ? function args : napi_generic_failure;                              \
  }

HOWL_NAPI(napi_get_cb_info,
          (napi_env env, napi_callback_info info, size_t* argc, napi_value* argv,
           napi_value* self, void** data),
          (env, info, argc, argv, self, data))
HOWL_NAPI(napi_throw_type_error, (napi_env env, const char* code, const char* message),
          (env, code, message))
HOWL_NAPI(napi_get_null, (napi_env env, napi_value* result), (env, result))
HOWL_NAPI(napi_get_boolean, (napi_env env, bool value, napi_value* result), (env, value, result))
HOWL_NAPI(napi_create_double, (napi_env env, double value, napi_value* result),
          (env, value, result))
HOWL_NAPI(napi_create_object, (napi_env env, napi_value* result), (env, result))
HOWL_NAPI(napi_create_string_utf8,
          (napi_env env, const char* text, size_t length, napi_value* result),
          (env, text, length, result))
HOWL_NAPI(napi_create_function,
          (napi_env env, const char* name, size_t length, napi_callback callback, void* data,
           napi_value* result),
          (env, name, length, callback, data, result))
HOWL_NAPI(napi_set_named_property,
          (napi_env env, napi_value object, const char* name, napi_value value),
          (env, object, name, value))
HOWL_NAPI(napi_define_properties,
          (napi_env env, napi_value object, size_t count,
           const napi_property_descriptor* properties),
          (env, object, count, properties))
HOWL_NAPI(napi_is_array, (napi_env env, napi_value value, bool* result), (env, value, result))
HOWL_NAPI(napi_get_array_length, (napi_env env, napi_value value, uint32_t* result),
          (env, value, result))
HOWL_NAPI(napi_get_element,
          (napi_env env, napi_value object, uint32_t index, napi_value* result),
          (env, object, index, result))
HOWL_NAPI(napi_get_value_uint32, (napi_env env, napi_value value, uint32_t* result),
          (env, value, result))
HOWL_NAPI(napi_get_value_double, (napi_env env, napi_value value, double* result),
          (env, value, result))
HOWL_NAPI(napi_get_value_string_utf8,
          (napi_env env, napi_value value, char* text, size_t size, size_t* result),
          (env, value, text, size, result))
HOWL_NAPI(napi_is_buffer, (napi_env env, napi_value value, bool* result), (env, value, result))
HOWL_NAPI(napi_get_buffer_info,
          (napi_env env, napi_value value, void** data, size_t* length),
          (env, value, data, length))
HOWL_NAPI(napi_create_promise, (napi_env env, napi_deferred* deferred, napi_value* promise),
          (env, deferred, promise))
HOWL_NAPI(napi_resolve_deferred, (napi_env env, napi_deferred deferred, napi_value value),
          (env, deferred, value))
HOWL_NAPI(napi_create_async_work,
          (napi_env env, napi_value resource, napi_value name,
           napi_async_execute_callback execute, napi_async_complete_callback complete,
           void* data, napi_async_work* result),
          (env, resource, name, execute, complete, data, result))
HOWL_NAPI(napi_queue_async_work, (napi_env env, napi_async_work work), (env, work))
HOWL_NAPI(napi_delete_async_work, (napi_env env, napi_async_work work), (env, work))

#undef HOWL_NAPI

// What Node calls when it loads the file.
#define NAPI_MODULE(name, init)                                                          \
  extern "C" __declspec(dllexport) napi_value napi_register_module_v1(napi_env env,      \
                                                                      napi_value exports) { \
    return init(env, exports);                                                           \
  }                                                                                      \
  extern "C" __declspec(dllexport) int32_t node_api_module_get_api_version_v1() { return 8; }
