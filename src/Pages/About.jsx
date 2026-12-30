import React from "react";
import { Container, Row, Col, Image } from 'react-bootstrap';
import { useTranslation } from "react-i18next";
import PageTitle from "../Components/PageTitle";
import Seo from "../Components/Seo";
import "../Css/About.css";
import "../Css/HtmlBeautify.css";

function AboutUs() {
  const { t } = useTranslation();

  return (
    <main className="about-page">
      <Seo
        title="About Roseneath Holiday Park | Lake Willinton Holiday Park"
        description="Learn about Roseneath Holiday Park, its nature lodgings, local attractions and family-friendly camping experiences near Lake Willinton."
        canonical="https://roseneathholidaypark.au/about-us"
        image="/logo192.png"
        keywords="Roseneath Holiday Park, Lake Willinton holiday, camping park, nature accommodation, family stay"
      />

      <header className="park-hero">
        <div className="container">
          <p>Roseneath Holiday Park</p>
          <h1>{t("aboutUs.pageTitle")}</h1>
        </div>
      </header>

      <section className='info-section'>
        <div className='container'>
          <div className='park-story'>
            <div className='image-col'>
              <img
                src='/IMG_E5149.jpg'
                alt={t("aboutUs.imageAlt")}
                className='about-image'
              />
            </div>
            <div className='text-col'>
              <h2>{t("aboutUs.section1.slogan")}</h2>
              <p>{t("aboutUs.section1.paragraph1")}</p>
              <p>{t("aboutUs.section1.paragraph2")}</p>
            </div>
          </div>
          <details className="park-history">
            <summary>{t("aboutUs.historyTitle")}</summary>
            <p>{t("aboutUs.section1.paragraph3")}</p>
            {t("aboutUs.section1.paragraph4").split("\n").map(paragraph => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </details>

          <div className='subsections-grid'>
            {["location", "amenities", "nature", "shop", "nearbyAttractions", "localStory"].map(key => (
              <div className="subsection" key={key}>
                <h3>{t(`aboutUs.section1.${key}.title`)}</h3>
                <p>{t(`aboutUs.section1.${key}.content`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className='why-visit-section'>
        <div className='container'>
          <h2 className='section-title'>{t("aboutUs.section2.title")}</h2>
          <div className='why-visit-content'>
            <p>{t("aboutUs.section2.intro")}</p>
            <p className='vision-text'><strong>{t("aboutUs.section2.vision")}</strong></p>
          </div>
        </div>
      </section>

      <section className='flexible-accommodation-section'>
        <div className='container'>
          <h2 className='section-title'>{t("aboutUs.section7.title")}</h2>
          <div className='qa-item'>
            <h3 className='qa-question'>{t("aboutUs.section7.question")}</h3>
            <p>{t("aboutUs.section7.answer")}</p>
          </div>
          <div className='qa-item'>
            <p>{t("aboutUs.section7.capacity")}</p>
            <p className='vision-text'><strong>{t("aboutUs.section7.vision")}</strong></p>
          </div>
        </div>
      </section>

      <section className='membership-section'>
        <div className='container'>
          <h2 className='section-title'>{t("aboutUs.section8.title")}</h2>
          <div className='membership-content'>
            <p><strong>{t("aboutUs.section8.membershipCard")}</strong></p>
            <p>{t("aboutUs.section8.offersInclude")}</p>

            <div className='qa-item'>
              <h3 className='qa-question'>{t("aboutUs.section8.pricingQuestion")}</h3>
              <p>{t("aboutUs.section8.pricingAnswer")}</p>
            </div>

            <p><strong>{t("aboutUs.section8.ecosystem")}</strong></p>
            <p>{t("aboutUs.section8.barterSystem")}</p>
            <p><strong>{t("aboutUs.section8.purpose")}</strong></p>

            <div className='qa-item'>
              <p><strong>{t("aboutUs.section8.howItWorks")}</strong></p>
            </div>
          </div>
        </div>
      </section>

      <section className='park-events'>
        <div className='container'>
          <h2 className='section-title'>{t("aboutUs.section13.title")}</h2>
          <div className='activities-content'>
            <p><strong>{t("aboutUs.section13.activities")}</strong></p>

            <div className='qa-item'>
              <h3 className='qa-question'>{t("aboutUs.section13.facilitiesQuestion")}</h3>
              <p>{t("aboutUs.section13.facilitiesAnswer")}</p>
            </div>

            <div className='qa-item'>
              <h3 className='qa-question'>{t("aboutUs.section13.eventsQuestion")}</h3>
              <p>{t("aboutUs.section13.eventsAnswer")}</p>
            </div>

            <p><strong>{t("aboutUs.section13.customEvents")}</strong></p>
            <p>{t("aboutUs.section13.catering")}</p>
            <p className='vision-text'><strong>{t("aboutUs.section13.horsesAllowed")}</strong></p>


          </div>
        </div>
      </section>

      <section className="park-facilities">
        <div className="container" dangerouslySetInnerHTML={{ __html: t("facility") }} />
      </section>

      <section className="about-attraction">
        <Container>
          <h2>{t("home_attraction")}</h2>
          <Row className="about-attraction-row">
            <Col><Image loading="lazy" alt="" src="/about/Lakes_Entrance.webp" /></Col>
            <Col><div dangerouslySetInnerHTML={{ __html: t('lakes_entrance') }}/></Col>
          </Row>
          <Row className="about-attraction-row">
            <Col><div dangerouslySetInnerHTML={{ __html: t('metung') }}/></Col>
            <Col><Image loading="lazy" alt="" src="/about/Metung.webp" /></Col>
          </Row>
          <Row className="about-attraction-row">
            <Col><Image loading="lazy" alt="" src="/about/Mount_Hotham.webp" /></Col>
            <Col><div dangerouslySetInnerHTML={{ __html: t('mount_hotham') }}/></Col>
          </Row>
          <Row className="about-attraction-row">
            <Col><div dangerouslySetInnerHTML={{ __html: t('phillip_island_penguin_parade') }}/></Col>
            <Col><Image loading="lazy" alt="" src="/about/Phillip_Island_Penguin_Parade.webp" /></Col>
          </Row>
          <Row className="about-attraction-row">
            <Col><Image loading="lazy" alt="" src="/about/Wilsons_Promontory_National_Park.jpg" /></Col>
            <Col><div dangerouslySetInnerHTML={{ __html: t('wp_national_park') }}/></Col>
          </Row>
          <Image loading="lazy" alt="" src="/about/Sale_Explorers_Guide.jpg" />
        </Container>
      </section>
    </main>
  );
}

export default AboutUs;
