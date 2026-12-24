//! The HTTP calls the sign-in needs, behind a trait so the flow can be tested without a network.

use std::time::Duration;

use serde_json::Value;

use super::OAuthError;

pub trait HttpClient: Send + Sync {
    /// POSTs a form and returns the JSON answer (`Null` for an empty body).
    fn post_form(&self, url: &str, form: &[(&str, &str)]) -> Result<Value, OAuthError>;

    /// GETs JSON, optionally with a bearer token.
    fn get_json(&self, url: &str, bearer: Option<&str>) -> Result<Value, OAuthError>;
}

pub struct UreqClient;

impl UreqClient {
    fn agent() -> ureq::Agent {
        ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_global(Some(Duration::from_secs(30)))
            .build()
            .into()
    }
}

fn read_json(mut response: ureq::http::Response<ureq::Body>) -> Result<Value, OAuthError> {
    let status = response.status().as_u16();
    let text = response.body_mut().read_to_string().unwrap_or_default();
    let json = serde_json::from_str::<Value>(&text).unwrap_or(Value::Null);
    if (200..300).contains(&status) {
        return Ok(json);
    }
    let detail = json["error"]
        .as_str()
        .or_else(|| json["error"]["code"].as_str())
        .or_else(|| json["error_description"].as_str())
        .unwrap_or("no details")
        .to_owned();
    Err(OAuthError::Rejected { status, detail })
}

fn network_error(error: &ureq::Error) -> OAuthError {
    OAuthError::Network(match error {
        ureq::Error::Timeout(_) => "the service did not answer in time".to_owned(),
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed | ureq::Error::HostNotFound => {
            "could not reach the service; check the network connection".to_owned()
        }
        _ => "a network error occurred".to_owned(),
    })
}

impl HttpClient for UreqClient {
    fn post_form(&self, url: &str, form: &[(&str, &str)]) -> Result<Value, OAuthError> {
        let body = url::form_urlencoded::Serializer::new(String::new())
            .extend_pairs(form)
            .finish();
        let response = Self::agent()
            .post(url)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .send(body)
            .map_err(|error| network_error(&error))?;
        read_json(response)
    }

    fn get_json(&self, url: &str, bearer: Option<&str>) -> Result<Value, OAuthError> {
        let mut request = Self::agent().get(url);
        if let Some(token) = bearer {
            request = request.header("Authorization", format!("Bearer {token}"));
        }
        read_json(request.call().map_err(|error| network_error(&error))?)
    }
}
